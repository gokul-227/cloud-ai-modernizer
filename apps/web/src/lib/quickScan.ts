export type Signal = {
  severity: "High" | "Medium" | "Info";
  title: string;
  reason: string;
  target: string;
  line?: number;
};

type Rule = Signal & { match: RegExp; files?: RegExp };
const rules: Rule[] = [
  {
    severity: "High", title: "Possible embedded credential",
    match: /(?:\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|client_secret|token)["']?\s*[:=]\s*["'][^"'\r\n]{6,}["']|^[ \t]*(?:export[ \t]+)?(?:[\w]+_)?(?:PASSWORD|PASSWD|API_KEY|SECRET|SECRET_KEY|ACCESS_TOKEN|TOKEN)[ \t]*=[ \t]*[a-z0-9_+./=-]{8,}[ \t]*$|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bAKIA[A-Z0-9]{16}\b)/im,
    reason: "A literal or key marker may expose access to anyone who can read the source.",
    target: "Verify privately. Revoke and rotate real credentials and load replacements from a secret store.",
  },
  {
    severity: "High", title: "Python 2 syntax", files: /\.pyw?$/i,
    match: /^[ \t]*print[ \t]+(?![ \t(=])\S|\b(?:xrange|raw_input|iteritems)\s*\(|\bexcept\s+\w+\s*,\s*\w+\s*:/m,
    reason: "Python 3 changed print and removed several built-ins and dictionary methods.",
    target: "Move to Python 3 with print(), range(), input() and items(). Test text and bytes separately.",
  },
  {
    severity: "Medium", title: "Deprecated Java API", files: /\.java$/i,
    match: /\b(?:System\.runFinalizersOnExit|Thread\.(?:stop|suspend|resume)|new\s+(?:Integer|Long|Boolean|Short|Double|Float|Byte|Character)|void\s+finalize|new\s+Date\s*\(\s*\)\.getYear)\s*\(|\bjava\.util\.Date\s+(\w+)\b[^{}]{0,800}?\b\1\.getYear\s*\(/,
    reason: "Legacy lifecycle, boxing or date calls need review before a JDK upgrade. Check the receiver type.",
    target: "Prefer explicit cleanup, cooperative cancellation, valueOf or java.time on a supported JDK.",
  },
  {
    severity: "Medium", title: ".NET Framework coupling", files: /\.(?:cs|vb|aspx|config|[cv][sb]proj)$/i,
    match: /\bSystem\.Web\b|\bHttpContext\.Current\b|<TargetFrameworkVersion>v[1-4]\.|<TargetFramework>net4\d/i,
    reason: "Classic web hosting or project targets can block a runtime change.",
    target: "Isolate web dependencies and test an SDK-style project on a supported .NET runtime.",
  },
  {
    severity: "High", title: "AngularJS bindings", files: /\.(?:[cm]?[jt]sx?|html?)$/i,
    match: /\bangular\.module\s*\(|\bng-(?:app|controller|repeat|model)\s*=|\$scope\./,
    reason: "Controllers and templates rely on the AngularJS scope lifecycle.",
    target: "Move one route to Angular or React behind a tested data adapter.",
  },
  {
    severity: "Medium", title: "jQuery-era DOM access", files: /\.(?:[cm]?[jt]sx?|html?)$/i,
    match: /(?:\bjQuery|\$)\s*(?:\(|\.(?:ajax|getJSON|each)\s*\()/,
    reason: "Selectors and helpers may hide event or request behaviour. Other libraries also use $.",
    target: "Test event delegation and error handling before switching to DOM APIs and fetch.",
  },
  {
    severity: "Info", title: "COBOL program structure", files: /\.(?:cob|cbl|cpy|cobol)$/i,
    match: /\b(?:IDENTIFICATION|PROCEDURE|DATA)\s+DIVISION\s*\.|\bPROGRAM-ID\.|\bCOMP-3\b/i,
    reason: "Record layouts and numeric encodings can be part of an external contract.",
    target: "Document copybooks and reconcile batch output before changing a boundary.",
  },
];

// Inclusive old major ceilings. This is a review list, not a vulnerability feed.
const oldMajors = {
  npm: { angular: 1, jquery: 2, react: 16, express: 3, vue: 2, webpack: 4, "@angular/core": 12 },
  pip: { django: 3, flask: 1, numpy: 1, requests: 1, sqlalchemy: 1 },
  maven: { "spring-boot": 2, "spring-boot-starter-parent": 2, "spring-core": 5, "junit": 4, "log4j": 1 },
};

const mavenGroups: Record<string, string> = {
  "spring-boot": "org.springframework.boot",
  "spring-boot-starter-parent": "org.springframework.boot",
  "spring-core": "org.springframework",
  junit: "junit",
  log4j: "log4j",
};

const manifestName = /^(?:package\.json|requirements.*\.txt|pom\.xml)$/i;

function dependencies(code: string, name: string, warn?: (message: string) => void) {
  const found = new Map<string, Signal>();
  function check(kind: keyof typeof oldMajors, key: string, version: string) {
    const list: Record<string, number> = oldMajors[kind];
    const declared = kind === "maven" ? version.trim().replace(/\.(?:RELEASE|FINAL|SNAPSHOT)$/i, "") : version.trim();
    const major = declared.match(/^[~^v]?(\d+)(?:\.(?:\d+|[xX*])){0,3}(?:[-+][\w.+-]+)?$/)?.[1];
    if (!Object.hasOwn(list, key) || !major || Number(major) > list[key]) return;
    found.set(key, {
      title: key + " · old major", severity: "Medium",
      reason: "The declared version matches the local list of older releases. Resolved versions may differ.",
      target: "Check the lockfile and test a maintained major against your runtime and other dependencies.",
    });
  }
  if (/^package\.json$/i.test(name) || (!name && code.trimStart().startsWith("{"))) {
    const invalid = () => {
      const message = "Invalid package.json. Check the JSON and dependency sections.";
      if (!warn) throw new Error(message);
      warn(message);
    };
    let malformed = false;
    try {
      const manifest = JSON.parse(code);
      if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) throw new Error();

      for (const section of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
        const packages = manifest[section];
        if (packages === undefined) continue;
        if (!packages || typeof packages !== "object" || Array.isArray(packages)) {
          malformed = true;
          continue;
        }
        for (const [key, version] of Object.entries(packages)) {
          if (typeof version !== "string" || !version.trim()) malformed = true;
          else check("npm", key, version);
        }
      }
    } catch {
      if (name || /"(?:dependencies|devDependencies|peerDependencies|optionalDependencies)"\s*:/.test(code)) {
        malformed = true;
      }
    }
    if (malformed) invalid();
  }
  if (!name || /requirements.*\.txt$/i.test(name)) {
    for (const [, key, version] of code.matchAll(/^[ \t]*([\w.-]+)(?:\[[\w., -]+\])?[ \t]*(?:==|~=)[ \t]*(\d+(?:\.\d+)*)(?=[ \t;,#\r\n]|$)/gm)) {
      check("pip", key.toLowerCase(), version);
    }
  }
  if (!name || /pom\.xml$/i.test(name)) {
    const xml = code.replace(/<!--[\s\S]*?(?:-->|$)/g, "");
    for (const block of xml.split(/<(?:dependency|parent)\s*>/).slice(1)) {
      const item = block.split(/<\/(?:dependency|parent)\s*>/, 1)[0].split(/<exclusions\s*>/)[0];
      const group = item.match(/<groupId>\s*([\w.-]+)\s*<\/groupId>/)?.[1];
      const key = item.match(/<artifactId>\s*([\w.-]+)\s*<\/artifactId>/)?.[1];
      const version = item.match(/<version>\s*([^<\s]+)\s*<\/version>/)?.[1];
      if (key && version && (!group || mavenGroups[key] === group)) check("maven", key, version);
    }
  }
  return [...found.values()];
}

export function scan(code: string, name = "", warn?: (message: string) => void): Signal[] {
  if (code.includes("\0") || !code.trim()) throw new Error("Choose non-empty text files only.");
  const signals: Signal[] = [];
  for (const { files, match, title, severity, reason, target } of rules) {
    if (name && files && !files.test(name)) continue;
    const first = match.exec(code);
    if (!first) continue;
    const line = code.slice(0, first.index).split(/\r\n?|\n/).length;
    signals.push({ title, severity, reason, target, line });
  }
  if (name && !manifestName.test(name) && !rules.some(rule => rule.files?.test(name))) {
    warn?.("Credential checks only. Use a supported extension for language checks.");
    return signals;
  }
  return [...signals, ...dependencies(code, name, warn)];
}

export function summary(signals: Signal[], partial = false) {
  const counts = ["High", "Medium", "Info"].map(level =>
    signals.filter(signal => signal.severity === level).length + " " + level.toLowerCase());
  return "Legacy code quick scan · " + (partial ? "Partial scan · " : "") + counts.join(", ") +
    " signals. Static hints only. Try it locally at https://ai-software-modernizer.com/quick-scan/";
}
