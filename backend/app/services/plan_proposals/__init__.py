"""Recommend changes to a plan: the coach drafts them, the user applies some."""

from .context import find_candidates
from .proposals import (
    apply_proposal,
    create_proposal,
    discard_proposal,
    get_proposal,
    list_proposals,
)

__all__ = [
    "apply_proposal",
    "create_proposal",
    "discard_proposal",
    "find_candidates",
    "get_proposal",
    "list_proposals",
]
