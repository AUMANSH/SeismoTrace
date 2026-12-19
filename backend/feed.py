"""Fetch and normalize public USGS GeoJSON summary feeds."""

from datetime import datetime, timezone
import json
import math
import re
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

BASE = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/"
FEEDS = {key: BASE + key + ".geojson" for key in ("all_hour", "all_day", "all_week", "4.5_day")}
MAX_BYTES = 16 * 1024 * 1024
MAX_FEATURES = 12_000
IDENTIFIER = re.compile(r"[A-Za-z0-9_-]{1,100}\Z")


class FeedError(ValueError):
    """The payload or HTTP response did not satisfy the feed contract."""


def utc(value=None):
    value = datetime.now(timezone.utc) if value is None else value
    return value.astimezone(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")


def parse_cutoff(value):
    if not isinstance(value, str) or len(value) > 40:
        raise FeedError("Expected an ISO 8601 timestamp with a time zone")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            raise ValueError
        return utc(parsed)
    except (ValueError, OverflowError) as exc:
        raise FeedError("Expected an ISO 8601 timestamp with a time zone") from exc


def from_ms(value, name):
    if type(value) is not int or not 0 <= value <= 253402300799000:
        raise FeedError(f"{name} must be a Unix timestamp in milliseconds")
    try:
        seconds, millis = divmod(value, 1000)
        return utc(datetime.fromtimestamp(seconds, timezone.utc).replace(microsecond=millis * 1000))
    except (OverflowError, OSError, ValueError) as exc:
        raise FeedError(f"{name} is outside the supported timestamp range") from exc


def number(value, field, low, high):
    if type(value) not in (float, int) or not low <= value <= high or not math.isfinite(value):
        raise FeedError(f"{field} outside the supported range")
    return 0.0 if value == 0 else float(value)


def string(value, field, max_length, default=""):
    if value is None:
        return default
    if not isinstance(value, str) or len(value) > max_length:
        raise FeedError(f"{field} must be text up to {max_length} characters")
    return value


def safe_event_url(value):
    if not isinstance(value, str) or len(value) > 500 or any(ord(c) < 33 for c in value):
        return None
    try:
        url = urlsplit(value)
        if (url.scheme == "https" and url.netloc == "earthquake.usgs.gov"
                and url.path.startswith("/earthquakes/eventpage/")):
            return value
    except ValueError:
        pass
    return None


def normalize(feature, fixture=False):
    if not isinstance(feature, dict) or feature.get("type") != "Feature":
        raise FeedError("Expected a GeoJSON Feature")
    key = feature.get("id")
    if not isinstance(key, str) or not IDENTIFIER.fullmatch(key):
        raise FeedError("Invalid event identifier")
    props, geom = feature.get("properties"), feature.get("geometry")
    if not isinstance(props, dict) or not isinstance(geom, dict) or geom.get("type") != "Point":
        raise FeedError("Expected event properties and Point geometry")
    coords = geom.get("coordinates")
    if not isinstance(coords, list) or len(coords) != 3:
        raise FeedError("Expected longitude, latitude, and depth")
    magnitude = props.get("mag")
    if magnitude is not None:
        magnitude = number(magnitude, "magnitude", -20, 20)
    tsunami = props.get("tsunami")
    if tsunami is not None and (type(tsunami) is not int or tsunami not in (0, 1)):
        raise FeedError("Invalid USGS tsunami flag")
    return {
        "id": key,
        "title": string(props.get("title"), "title", 500, "Untitled event"),
        "place": string(props.get("place"), "place", 350, "Location not supplied"),
        "magnitude": magnitude,
        "time": from_ms(props.get("time"), "event time"),
        "updated": from_ms(props.get("updated"), "upstream update time"),
        "longitude": number(coords[0], "longitude", -180, 180),
        "latitude": number(coords[1], "latitude", -90, 90),
        "depth_km": number(coords[2], "depth", -100, 1000),
        "tsunami": None if tsunami is None else bool(tsunami),
        "alert": string(props.get("alert"), "alert", 40, None),
        "status": string(props.get("status"), "status", 40, "unknown"),
        "event_type": string(props.get("type"), "event type", 100, "unknown"),
        "url": None if fixture else safe_event_url(props.get("url")),
    }


def json_fields(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise FeedError("Feed contains duplicate JSON fields")
        result[key] = value
    return result


def bad_constant(_):
    raise FeedError("Feed contains a non-finite number")


def parse_feed(raw, fixture=False):
    if len(raw) > MAX_BYTES:
        raise FeedError("Feed exceeds size limit")
    try:
        payload = json.loads(raw, object_pairs_hook=json_fields, parse_constant=bad_constant)
    except FeedError:
        raise
    except (ValueError, UnicodeError, RecursionError) as exc:
        raise FeedError("Feed is not valid JSON") from exc
    if not isinstance(payload, dict) or payload.get("type") != "FeatureCollection":
        raise FeedError("Expected a GeoJSON FeatureCollection")
    metadata, features = payload.get("metadata"), payload.get("features")
    if not isinstance(metadata, dict) or not isinstance(features, list) or len(features) > MAX_FEATURES:
        raise FeedError("Missing feed metadata or invalid features collection")
    if metadata.get("status") != 200 or type(metadata.get("count")) is not int or metadata["count"] != len(features):
        raise FeedError("Upstream feed status or event count is invalid")
    generated_at = from_ms(metadata.get("generated"), "feed generation time")
    records = []
    seen = set()
    for position, feature in enumerate(features, 1):
        try:
            event = normalize(feature, fixture=fixture)
        except FeedError as exc:
            raise FeedError(f"Feature {position}: {exc}") from exc
        if event["id"] in seen:
            raise FeedError("Feed contains duplicate event IDs")
        seen.add(event["id"])
        records.append(event)
    return generated_at, records


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise FeedError(f"Unexpected HTTP redirect ({code}) from the fixed USGS feed")


def fetch(feed, timeout=12):
    url = FEEDS.get(feed)
    if url is None:
        raise FeedError("Feed is not on the USGS allowlist")
    req = Request(url, headers={"Accept": "application/json", "User-Agent": "SeismoTrace/1.0 (portfolio project)"})
    try:
        with build_opener(NoRedirect()).open(req, timeout=timeout) as response:
            if response.status != 200 or response.headers.get_content_type() not in ("application/json", "application/geo+json"):
                raise FeedError("Unexpected USGS response status or content type")
            raw = response.read(MAX_BYTES + 1)
    except HTTPError as exc:
        raise FeedError(f"USGS returned HTTP {exc.code}") from exc
    except (OSError, TimeoutError) as exc:
        raise FeedError(f"USGS request failed ({type(exc).__name__})") from exc
    if len(raw) > MAX_BYTES:
        raise FeedError("Feed exceeds size limit")
    return raw
