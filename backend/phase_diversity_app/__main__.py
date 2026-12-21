"""python -m phase_diversity_app  (same as the `phase-diversity-app` command)"""

import sys

from .cli import main

if __name__ == "__main__":
    sys.exit(main())
