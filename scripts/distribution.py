"""Current manuals and release notes shared by all distributions."""
from pathlib import Path


def runtime_docs(version):
    return {Path("README.md"), Path("docs/images/workbench.png")} | {
        Path("docs", name + ".md") for name in (
            "GUIDE", "PHYSICS", "ACCESS", "ANALOG-VALIDATION-UA", "FORMAT",
            "LIBRARY-AUDIT", "RELEASE-" + version,
        )
    }
