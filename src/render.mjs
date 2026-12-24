/**
 * Tiny dependency-free template renderer.
 *
 * Supported syntax:
 *   {{project.owner}}           interpolation (dotted paths)
 *   {{this}} / {{@index}} / {{@key}}
 *   {{#if expr}}...{{else}}...{{/if}}
 *   {{#each expr}}...{{else}}...{{/each}}
 *   {{! comment }}
 *
 * Literal GitHub Actions expressions like `${{ github.ref }}` are preserved.
 * Write `\{{` if a template really needs a literal `{{`.
 */

function tokenizeLiteralCheck(template, index) {
  if (template.startsWith("\\{{", index)) return { type: "escaped", length: 3 };
  if (template.startsWith("${{", index)) return { type: "dollar", length: 3 };
  return null;
}

function parseTemplate(template) {
  let index = 0;

  function parseNodes(stopTags) {
    const nodes = [];
    let text = "";
    const flushText = () => {
      if (text) {
        nodes.push({ type: "text", value: text });
        text = "";
      }
    };

    while (index < template.length) {
      const literal = tokenizeLiteralCheck(template, index);
      if (literal) {
        if (literal.type === "escaped") {
          text += "{{";
          index += literal.length;
        } else {
          text += "${{";
          index += literal.length;
        }
        continue;
      }

      if (template.startsWith("{{", index)) {
        const end = template.indexOf("}}", index + 2);
        if (end === -1) {
          throw new Error("Unclosed template tag: missing '}}'");
        }
        const tag = template.slice(index + 2, end).trim();
        index = end + 2;

        if (tag.startsWith("!")) continue;

        if (tag.startsWith("/")) {
          const name = tag.slice(1).trim();
          if (!stopTags.includes(tag) && !stopTags.some((s) => s === name || `/${name}` === s)) {
            throw new Error(`Unexpected closing tag {{${tag}}}`);
          }
          flushText();
          return { nodes, stopTag: tag };
        }

        if (tag === "else") {
          if (!stopTags.some((s) => s === "else" || s === "/if" || s === "/each")) {
            throw new Error("Unexpected {{else}} outside a block");
          }
          flushText();
          return { nodes, stopTag: "else" };
        }

        if (tag.startsWith("#if ") || tag.startsWith("#each ")) {
          const kind = tag.startsWith("#if ") ? "if" : "each";
          const expr = tag.slice(kind.length + 1).trim();
          if (!expr) throw new Error(`Missing expression in {{${tag}}}`);
          flushText();
          const consequent = parseNodes(["else", `/${kind}`]);
          let alternate = { nodes: [] };
          if (consequent.stopTag === "else") {
            alternate = parseNodes([`/${kind}`]);
            if (alternate.stopTag !== `/${kind}`) {
              throw new Error(`Unclosed {{#${kind} ${expr}}} block`);
            }
          } else if (consequent.stopTag !== `/${kind}`) {
            throw new Error(`Unclosed {{#${kind} ${expr}}} block`);
          }
          nodes.push({
            type: kind,
            expr,
            consequent: consequent.nodes,
            alternate: alternate.nodes,
          });
          continue;
        }

        if (tag.startsWith("#")) {
          throw new Error(`Unknown block helper {{${tag}}}`);
        }

        flushText();
        nodes.push({ type: "var", expr: tag });
        continue;
      }

      text += template[index];
      index += 1;
    }

    if (stopTags.length > 0) {
      throw new Error(`Unclosed template block; expected ${stopTags.join(" or ")}`);
    }
    flushText();
    return { nodes, stopTag: null };
  }

  return parseNodes([]).nodes;
}

function resolvePath(expr, frames) {
  const parts = expr.split(".");
  let current;
  let start = 0;

  if (parts[0] === "@root") {
    current = frames[0].value;
    start = 1;
  } else if (parts[0] === "@index" || parts[0] === "@key") {
    for (let i = frames.length - 1; i >= 0; i -= 1) {
      if (frames[i].meta) {
        return frames[i].meta[parts[0] === "@index" ? "index" : "key"];
      }
    }
    return undefined;
  } else if (parts[0] === "this" || parts[0] === ".") {
    current = frames[frames.length - 1].value;
    start = 1;
  } else {
    let found = false;
    for (let i = frames.length - 1; i >= 0; i -= 1) {
      const value = frames[i].value;
      if (value !== null && typeof value === "object" && Object.hasOwn(value, parts[0])) {
        current = value[parts[0]];
        found = true;
        break;
      }
    }
    if (!found) return undefined;
    start = 1;
  }

  for (let i = start; i < parts.length; i += 1) {
    if (current === null || current === undefined) return undefined;
    if (typeof current !== "object") return undefined;
    current = current[parts[i]];
  }
  return current;
}

const MISSING = Symbol("missing");

function evaluate(expr, frames) {
  const normalized = expr.trim();
  if (normalized === "this" || normalized === ".") {
    return frames[frames.length - 1].value;
  }
  if (normalized === "@index" || normalized === "@key" || normalized.startsWith("@root")) {
    return resolvePath(normalized, frames);
  }
  if (normalized.startsWith("@")) {
    throw new Error(`Unknown template metadata variable: ${normalized}`);
  }
  const first = normalized.split(".")[0];
  for (let i = frames.length - 1; i >= 0; i -= 1) {
    const value = frames[i].value;
    if (value !== null && typeof value === "object" && Object.hasOwn(value, first)) {
      const resolved = resolvePath(normalized, frames);
      if (resolved !== undefined) return resolved;
    } else if (value !== null && typeof value === "object") {
      // An object scope existed without the key; keep checking outer scopes.
    } else if (i === frames.length - 1) {
      return undefined;
    }
  }
  return undefined;
}

function isTruthy(value) {
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(value);
}

function stringify(value, expr) {
  if (value === undefined || value === null) {
    throw new Error(`Unknown template variable: {{${expr}}}`);
  }
  if (typeof value === "object") {
    throw new Error(`Template variable {{${expr}}} resolved to an object/array`);
  }
  return String(value);
}

function renderNodes(nodes, frames) {
  let output = "";
  for (const node of nodes) {
    if (node.type === "text") {
      output += node.value;
    } else if (node.type === "var") {
      const value = evaluate(node.expr, frames);
      if (value === MISSING) throw new Error(`Unknown template variable: {{${node.expr}}}`);
      output += stringify(value, node.expr);
    } else if (node.type === "if") {
      const value = evaluate(node.expr, frames);
      output += renderNodes(isTruthy(value) ? node.consequent : node.alternate, frames);
    } else if (node.type === "each") {
      const value = evaluate(node.expr, frames);
      if (Array.isArray(value)) {
        if (value.length === 0) {
          output += renderNodes(node.alternate, frames);
        } else {
          value.forEach((item, index) => {
            output += renderNodes(node.consequent, [
              ...frames,
              { value: item, meta: { index, key: index } },
            ]);
          });
        }
      } else if (value && typeof value === "object") {
        const entries = Object.entries(value);
        if (entries.length === 0) {
          output += renderNodes(node.alternate, frames);
        } else {
          for (const [key, item] of entries) {
            output += renderNodes(node.consequent, [
              ...frames,
              { value: item, meta: { index: key, key } },
            ]);
          }
        }
      } else if (value === undefined || value === null || value === false) {
        output += renderNodes(node.alternate, frames);
      } else {
        throw new Error(`Cannot iterate over non-array value in {{#each ${node.expr}}}`);
      }
    } else {
      throw new Error(`Unsupported template node: ${node.type}`);
    }
  }
  return output;
}

export function renderTemplate(template, context) {
  const nodes = parseTemplate(template);
  return renderNodes(nodes, [{ value: context, meta: null }]);
}

export function findUnresolvedPlaceholders(text) {
  const matches = [];
  const regex = /(^|[^$\\])\{\{\s*([^{}]+?)\s*\}\}/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match[2].startsWith("!")) continue;
    if (match[2].startsWith("#") || match[2].startsWith("/") || match[2] === "else") continue;
    matches.push(match[2]);
  }
  return matches;
}
