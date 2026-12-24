import test from "node:test";
import assert from "node:assert/strict";
import { findUnresolvedPlaceholders, renderTemplate } from "../src/render.mjs";

test("renders dotted variables and repeated items", () => {
  const template =
    "{{project.name}}/{{project.owner}}\n{{#each items}}- {{name}}: {{value}}\n{{/each}}";
  const output = renderTemplate(template, {
    project: { name: "Demo", owner: "acme" },
    items: [
      { name: "a", value: 1 },
      { name: "b", value: 2 },
    ],
  });
  assert.equal(output, "Demo/acme\n- a: 1\n- b: 2\n");
});

test("supports nested each, @index, @key, and outer scope lookups", () => {
  const output = renderTemplate(
    "{{#each groups}}{{name}}:{{#each members}}{{@index}}={{this}},{{/each}};{{/each}}|{{#each map}}{{@key}}={{this}};{{/each}}|{{project.owner}}",
    {
      project: { owner: "acme" },
      groups: [
        { name: "g1", members: ["x", "y"] },
        { name: "g2", members: [] },
      ],
      map: { a: 1, b: 2 },
    },
  );
  assert.equal(output, "g1:0=x,1=y,;g2:;|a=1;b=2;|acme");
});

test("supports if/else and each/else", () => {
  const template =
    "{{#if flag}}yes{{else}}no{{/if}}|{{#if empty}}bad{{else}}empty-ok{{/if}}|{{#each list}}x{{else}}none{{/each}}";
  assert.equal(
    renderTemplate(template, { flag: true, empty: [], list: [] }),
    "yes|empty-ok|none",
  );
  assert.equal(
    renderTemplate(template, { flag: false, empty: [1], list: [1] }),
    "no|bad|x",
  );
});

test("preserves GitHub Actions expressions and supports escaped braces", () => {
  const output = renderTemplate(
    "group: ci-${{ github.ref }}\nrun: ${{ github.event_name == 'pull_request' }}\nliteral: \\{{not-a-var}}",
    {},
  );
  assert.equal(
    output,
    "group: ci-${{ github.ref }}\nrun: ${{ github.event_name == 'pull_request' }}\nliteral: {{not-a-var}}",
  );
});

test("throws on unknown variables and malformed blocks", () => {
  assert.throws(
    () => renderTemplate("{{project.missing}}", { project: {} }),
    /Unknown template variable/,
  );
  assert.throws(() => renderTemplate("{{#if x}}open", { x: true }), /Unclosed/);
  assert.throws(() => renderTemplate("{{#each x}}a{{/each}}", { x: 5 }), /Cannot iterate/);
});

test("findUnresolvedPlaceholders ignores actions expressions and block tags", () => {
  const text =
    "${{ github.ref }} {{project.owner}} {{#if x}} {{! comment }} \\{{literal}}";
  assert.deepEqual(findUnresolvedPlaceholders(text), ["project.owner"]);
});
