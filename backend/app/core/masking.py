"""Text masking rules, free of app imports so models, services and migrations can share them.

`services/privacy.py` decides who sees masked text; this module only knows how to mask it and how to build the
student-facing search text from the masked result.
"""

import re

HIDDEN = "[hidden]"

# Student IDs have 6 to 10 digits. No word boundaries: "ID2024001234" and "ID_2024001234" must be hidden too.
_LONG_NUMBER = re.compile(r"\d{6,}")
# The lookbehind starts a match only at the beginning of a run. Without it a long run with no "@" is rescanned from
# every character (quadratic), and anyone can put such text in a public lost-item report.
_EMAIL = re.compile(r"(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")
# Digit groups joined by spaces, dots, dashes or brackets that add up to 9+ digits (phone
# numbers). ISO dates (2026-01-10) have only 8 digits and stay readable.
_PHONE = re.compile(r"(?<![\w])\+?\(?\d[\d\s().-]{7,}\d(?![\w])")


def _digit_count(value: str) -> int:
    return sum(c.isdigit() for c in value)


def _mask_phone(match: re.Match) -> str:
    return HIDDEN if _digit_count(match.group(0)) >= 9 else match.group(0)


def mask_contact_details(text: str | None) -> str | None:
    if not text:
        return text
    return _PHONE.sub(_mask_phone, _EMAIL.sub(HIDDEN, text))


def mask_identity_numbers(text: str | None) -> str | None:
    return _LONG_NUMBER.sub(HIDDEN, text) if text else text


def public_text(text: str | None, *, sensitive: bool) -> str | None:
    """Text as a student may see it."""
    text = mask_contact_details(text)
    return mask_identity_numbers(text) if sensitive else text


def public_search_text(*fields: str | None, sensitive: bool) -> str | None:
    """What a student's keyword may match: the masked text, lower-cased, never the stored text. Searching the
    stored text would let partial queries ("0917", "09171", ...) recover a number that responses hide.
    None (matches nothing) for sensitive records, whose free text students cannot search at all."""
    if sensitive:
        return None
    return "\n".join(mask_contact_details(f) or "" for f in fields).lower()
