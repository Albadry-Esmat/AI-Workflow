#!/usr/bin/env node
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const LINK_PATTERN = /\[[^\]]*\]\(\s*(<[^>\n]+>|(?:\\.|[^()\s])+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;

function walk(directory, files = []) {
  if (!fs.existsSync(directory)) return files;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (entry.isFile() && entry.name.endsWith(".md")) files.push(full);
  }
  return files;
}

function markdownLinks(markdown) {
  const visible = markdown.replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, "");
  return [...visible.matchAll(LINK_PATTERN)].map((match) => {
    let target = match[1].trim();
    if (target.startsWith("<") && target.endsWith(">")) target = target.slice(1, -1);
    return target.replace(/\\([()\\])/g, "$1");
  });
}

function checkMarkdownLinks(markdown, sourceFile, root = ROOT) {
  const failures = [];
  for (const rawTarget of markdownLinks(markdown)) {
    if (/^(?:https?:\/\/|mailto:|#)/i.test(rawTarget)) continue;
    const pathPart = decodeURIComponent(rawTarget.split(/[?#]/, 1)[0]);
    if (!pathPart) continue;
    if (path.isAbsolute(pathPart)) {
      failures.push({ target: rawTarget, reason: "absolute filesystem links are not portable" });
      continue;
    }
    const target = path.resolve(path.dirname(sourceFile), pathPart);
    if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
      failures.push({ target: rawTarget, reason: "link escapes the repository root" });
      continue;
    }
    if (!fs.existsSync(target)) failures.push({ target: rawTarget, reason: "target does not exist" });
  }
  return failures;
}

function main() {
  const files = [...walk(path.join(ROOT, "docs")), ...walk(path.join(ROOT, "examples"))];
  for (const entry of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".md")) files.push(path.join(ROOT, entry.name));
  }
  const broken = [];
  for (const filePath of files) {
    const content = fs.readFileSync(filePath, "utf8");
    for (const failure of checkMarkdownLinks(content, filePath)) {
      broken.push(`  FAIL: ${path.relative(ROOT, filePath)} → ${failure.target} (${failure.reason})`);
    }
  }
  if (broken.length > 0) {
    console.error("=== Broken internal links ===");
    console.error(broken.join("\n"));
    return 1;
  }
  console.log(`  PASS: All internal Markdown links resolve (${files.length} files checked)`);
  return 0;
}

if (require.main === module) process.exitCode = main();
module.exports = { checkMarkdownLinks, markdownLinks };
