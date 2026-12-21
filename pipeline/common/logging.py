"""Structured stdlib logging configuration for pipeline commands.

Logging is opt-in: the default level is WARNING so existing command output is
unchanged unless ``POWERWATCH_LOG_LEVEL`` is set explicitly.
"""

from __future__ import annotations

import logging
import os

LOG_LEVEL_ENV = "POWERWATCH_LOG_LEVEL"
DEFAULT_LOG_LEVEL = "WARNING"
LOG_FORMAT = "%(asctime)s level=%(levelname)s logger=%(name)s message=%(message)s"


def configure_logging(level: str | int | None = None) -> logging.Logger:
    """Configure root logging with key=value records and return the pipeline logger."""
    resolved = level if level is not None else os.getenv(LOG_LEVEL_ENV, DEFAULT_LOG_LEVEL)
    logging.basicConfig(level=resolved, format=LOG_FORMAT)
    return get_logger("pipeline")


def get_logger(name: str) -> logging.Logger:
    """Return a named logger for pipeline modules."""
    return logging.getLogger(name)
