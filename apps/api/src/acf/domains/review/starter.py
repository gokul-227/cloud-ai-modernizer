"""Generate HCL from trusted templates only. Never interpolate repository strings."""

import io
import zipfile
from pathlib import Path

from .planning import Cloud, Row

PROVIDERS: dict[Cloud, tuple[str, str]] = {
    "aws": ("aws", "5.100.0"),
    "azure": ("azurerm", "4.30.0"),
    "gcp": ("google", "6.40.0"),
}
VARIABLES = {
    "private_subnets": "Private subnet identifiers for the container service in the reviewed VPC.",
    "prefix": "Short unique lowercase letters for resource names.",
    "region": "Deployment region chosen after checking data residency.",
    "image": "Reviewed container image reference, including its registry and digest.",
    "database_password": "Database administrator password supplied securely outside this archive.",
    "application_secret": "Application secret placeholder. Connect a secret manager before use.",
    "network_range": "Private network CIDR chosen after checking for overlap.",
    "project": "Google Cloud project identifier.",
    "db_size": "Database instance class, SKU or tier for the selected provider.",
    "db_user": "Database administrator name.",
}
COMPUTE = {"service", "frontend", "worker", "cron", "function"}


def files(cloud: Cloud, components: list[Row]) -> dict[str, str]:
    provider, version = PROVIDERS[cloud]
    settings = {
        "aws": "region = var.region",
        "azure": "features {}",
        "gcp": "project = var.project\n  region  = var.region",
    }[cloud]
    result = {
        "providers.tf": f'''terraform {{
  required_providers {{
    {provider} = {{
      source  = "hashicorp/{provider}"
      version = "= {version}"
    }}
  }}
}}

provider "{provider}" {{
  {settings}
}}

locals {{
  tags = {{ project = var.prefix }}
}}
'''
    }
    readme = """# Starter code – review before use

This is a starting point for review. It is not production-ready or provider-validated.
No infrastructure has been created. Resources can cost money. Check service availability,
names, sizing, quotas, permissions, encryption, private connectivity and backup policies.
Use provider authentication outside this folder and protect Terraform state.
Never commit variable values. Replace secret inputs with approved secret manager references.
Review the network and wire private subnets, identities, access controls and application settings.
Compute uses a container baseline, including for web apps and jobs. Add scheduling and routing.
Database examples use PostgreSQL. Verify engine compatibility and design data transfer separately.
Queues use provider messaging primitives. Configure consumers, delivery and retry policies.
Check the mapped services in the plan against these examples before choosing replacements.
Retained, retired and purchased services and unsupported kinds need manual review.
Numbers correspond to the component list in its original order. No source names are embedded.

"""
    kinds = {"network": ["base"]}
    for i, c in enumerate(components, 1):
        kind = "compute" if c["kind"] in COMPUTE else c["kind"]
        if c["strategy"] in {"retain", "retire", "repurchase"} or kind not in {
            "compute",
            "database",
            "storage",
            "queue",
        }:
            readme += f"- {i}: manual review\n"
            continue
        kinds.setdefault(kind, []).append(f"c{i}")
        readme += f"- {i}: {kind}\n"
    for kind, keys in kinds.items():
        template = (Path(__file__).parent / "terraform" / cloud / (kind + ".tf")).read_text()
        result[kind + ".tf"] = template.replace('["base"]', str(keys).replace("'", '"'))
    used = "".join(result.values())
    variables = []
    for name, description in VARIABLES.items():
        if f"var.{name}" in used or name == "application_secret":
            extra = "  sensitive   = true\n" if name in {"database_password", "application_secret"} else ""
            variables.append(f'''variable "{name}" {{
  description = "{description}"
  type        = {"list(string)" if name == "private_subnets" else "string"}
{extra}}}
''')
    return {**result, "variables.tf": "\n".join(variables), "README.md": readme}


def archive(contents: dict[str, str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, value in contents.items():
            z.writestr(name, value)
    return buf.getvalue()
