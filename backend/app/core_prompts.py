"""
Non-interactive handling of the core's confirmation prompts.

The core (``diversity.py`` / ``utilib.let_me_stop_here``) asks
``Do you want to continue anyway [y/n] ?`` with ``input()`` when a configuration
looks suspicious (Shannon sampling violated, very many phase points, ...).
A web backend has no terminal: we replace ``input`` *in the core's modules only*
(module attributes shadowing the builtin, never ``builtins.input``) by a hook
that either

- raises :class:`CorePromptRequired` carrying the core's warning text (default:
  the API answers 409 and the UI offers "Run anyway"), or
- answers ``"y"`` and records the warning (``force=True``).

This is the ONLY place that knows about the core's prompts. If the core gains a
non-interactive mode upstream (e.g. ``Opticsetup(..., interactive=False)``),
replace the body of :func:`core_prompt_policy` accordingly.
"""

import contextlib
from typing import Callable, Iterator

from app.core_loader import div, utilib

# Core modules whose global ``input`` is looked up by the prompts
_PROMPTING_MODULES = (div, utilib)
_MISSING = object()


class CorePromptRequired(Exception):
    """The core asked for a confirmation that the request did not give."""

    def __init__(self, message: str, prompt: str):
        super().__init__(message or prompt)
        self.message = message
        self.prompt = prompt


@contextlib.contextmanager
def core_prompt_policy(
    force: bool,
    take_context: Callable[[], str],
    on_forced: Callable[[str], None],
) -> Iterator[None]:
    """Answer the core's ``input()`` prompts without a terminal.

    Args:
        force: answer "y" to every prompt instead of raising.
        take_context: returns the text the core printed just before the prompt
            (its warning message).
        on_forced: called with that text when a prompt is auto-accepted.
    """

    def answer(prompt: str = "") -> str:
        context = take_context()
        if not force:
            raise CorePromptRequired(context, str(prompt))
        on_forced(context)
        return "y"

    saved = {m: m.__dict__.get("input", _MISSING) for m in _PROMPTING_MODULES}
    for module in _PROMPTING_MODULES:
        module.input = answer
    try:
        yield
    finally:
        for module, previous in saved.items():
            if previous is _MISSING:
                module.__dict__.pop("input", None)
            else:
                module.input = previous
