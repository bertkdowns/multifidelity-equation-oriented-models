// Sheet view: the selected formulation as rows of name | value | equation.
// Column A holds the block's input structs, the last column its output structs,
// and child blocks sit between them as cards showing only their public structs.
// Every equation is placed on the variable it `determines`.
import { resolveReference } from './graph.js';

const family = reference => reference.replace(/\[[^\]]*\]/g, '').trim();
const display = text => family(text).replace(/\s+/g, ' ');

export function equationText(equation) {
  const lhs = display(equation.lhs), rhs = display(equation.rhs);
  return lhs === family(equation.determines) ? `= ${rhs}` : `${lhs} = ${rhs}`;
}

function equations(formulation) {
  const all = Object.entries(formulation.constraints ?? {}).map(([name, equation]) => ({ name, equation }));
  for (const [name, derivative] of Object.entries(formulation.derivatives ?? {})) {
    all.push({ name, derivative: true, equation: {
      lhs: `d(${derivative.state})/d(${derivative.with_respect_to})`, rhs: derivative.rate,
      determines: derivative.determines, derivative } });
  }
  return all;
}

const references = text => text.match(/[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+/g) ?? [];

function childStructs(reference, child, definition) {
  if (!child.unresolved) return child.definition.structs ?? {};
  return definition.block_arguments?.[reference.block_argument]?.requires ?? {};
}

/**
 * Equations and connections from the parent formulation that supply this
 * occurrence's variables, keyed by this block's local variable path.
 */
export function parentLinks(parent, parentFormulation, alias) {
  const links = new Map();
  const formulation = parent?.definition.formulations?.[parentFormulation];
  if (!formulation) return links;
  const local = path => path.startsWith(`${alias}.`) ? path.slice(alias.length + 1) : null;
  for (const connection of Object.values(formulation.connections ?? {})) {
    const target = local(connection.to);
    if (!target) continue;
    const source = parent.definition.structs?.[connection.from] ? `${parent.alias}.${connection.from}` : connection.from;
    links.set(`struct:${target}`, `≡ ${source}`);
  }
  for (const { name, equation } of equations(formulation)) {
    const target = local(family(equation.determines));
    if (target) links.set(target, { name, text: equationText(equation), equation, from: parent.alias });
  }
  return links;
}

export function makeSheet(context, formulationName, registry, { links = new Map() } = {}) {
  const { definition, bindings = {} } = context;
  const formulation = definition.formulations?.[formulationName];
  const warnings = [];
  const sheet = { inputs: [], outputs: [], cards: [], warnings };
  if (!formulation) return sheet;

  const determined = new Map();
  const used = new Set();
  for (const item of equations(formulation)) {
    determined.set(family(item.equation.determines), item);
    for (const reference of references(`${item.equation.lhs} ${item.equation.rhs}`)) used.add(reference);
  }

  // Struct-level connections. A child struct connected to one of this block's
  // structs, or the receiving end of a child-to-child connection, collapses to
  // one "≡ other" row; this block's own receiving structs show the alias per variable.
  const collapsed = new Map(), ownAlias = new Map(), connected = new Set();
  const isOwn = path => !path.includes('.');
  for (const { from, to } of Object.values(formulation.connections ?? {})) {
    connected.add(from); connected.add(to);
    if (isOwn(to)) {
      if (isOwn(from)) ownAlias.set(to, from);
      else { ownAlias.set(to, from); collapsed.set(from, to); }
    } else collapsed.set(to, from);
  }

  function variables(prefix, struct, { own, owner }) {
    return Object.entries(struct.variables ?? {}).map(([name, variable]) => {
      const path = `${prefix}.${name}`;
      const row = { name, path, unit: variable.unit, dimensions: variable.dimensions ?? [] };
      const local = own ? path : null;
      const equation = determined.get(path);
      if (equation) row.equation = { name: equation.name, text: equationText(equation.equation), equation: equation.equation };
      else if (own && links.has(local)) {
        const link = links.get(local);
        row.equation = { name: link.name, text: link.text, equation: link.equation, from: link.from };
      } else if (own && links.has(`struct:${prefix}`)) row.alias = `${links.get(`struct:${prefix}`)}.${name}`;
      else if (own && ownAlias.has(prefix)) row.alias = `≡ ${ownAlias.get(prefix)}.${name}`;
      else if (own && formulation.external && struct.direction === 'output')
        row.external = { provider: formulation.external.provider, dependencies: formulation.external.dependencies?.[path] ?? [] };
      else if (!own && struct.direction === 'output') row.by = owner;
      row.used = own || used.has(path) || !!equation || connected.has(prefix);
      return row;
    });
  }

  for (const [name, struct] of Object.entries(definition.structs ?? {})) {
    const entry = { name, path: name, direction: struct.direction, vars: variables(name, struct, { own: true }) };
    (struct.direction === 'input' ? sheet.inputs : sheet.outputs).push(entry);
  }
  for (const [alias, reference] of Object.entries(formulation.blocks ?? {})) {
    let child;
    try { child = resolveReference(reference, bindings, registry); }
    catch (error) { warnings.push(error.message); child = { unresolved: true, definition: { id: reference.block ?? '?' } }; }
    const structs = Object.entries(childStructs(reference, child, definition)).map(([name, struct]) => {
      const path = `${alias}.${name}`;
      const entry = { name, path, direction: struct.direction, vars: variables(path, struct, { own: false, owner: alias }) };
      if (collapsed.has(path)) entry.alias = `≡ ${collapsed.get(path)}`;
      return entry;
    });
    const type = child.unresolved ? `<${reference.block_argument ?? reference.block}>` : child.definition.id;
    sheet.cards.push({ alias, type, child, structs, unresolved: !!child.unresolved,
      external: !child.unresolved && !!Object.values(child.definition.formulations ?? {})[0]?.external });
  }
  return sheet;
}

// ---- layout: whole-cell positions, rows counted from 0 ----

export const structRows = (struct, showUnused) => struct.alias ? 1 : 1 + struct.vars.filter(v => showUnused || v.used).length;
export const cardRows = (card, showUnused) => 1 + card.structs.reduce((sum, struct) => sum + structRows(struct, showUnused), 0);

export function stack(structs) {
  let row = 0;
  return structs.map(struct => { const placed = { struct, row }; row += structRows(struct, true); return placed; });
}

/** Default: every card in the first models column, in definition order. */
export function defaultLayout(cards, expanded = {}) {
  let row = 0;
  return Object.fromEntries(cards.map(card => { const at = [card.alias, { col: 0, row }]; row += cardRows(card, expanded[card.alias]); return at; }));
}

/**
 * Keep saved positions, place unknown cards below everything else, and push
 * overlapping cards down within each column so whole cards never overlap.
 * `pinned` (a card alias) keeps its row; others make way for it.
 */
export function placeCards(cards, saved = {}, expanded = {}, pinned = null) {
  const heights = Object.fromEntries(cards.map(card => [card.alias, cardRows(card, expanded[card.alias])]));
  const fallback = defaultLayout(cards, expanded);
  const positions = {};
  let bottom = 0;
  for (const card of cards) {
    const at = saved[card.alias];
    if (Number.isInteger(at?.col) && Number.isInteger(at?.row) && at.col >= 0 && at.row >= 0) {
      positions[card.alias] = { col: at.col, row: at.row };
      bottom = Math.max(bottom, at.row + heights[card.alias]);
    }
  }
  for (const card of cards) {
    if (positions[card.alias]) continue;
    positions[card.alias] = Object.keys(saved).length ? { col: 0, row: bottom } : fallback[card.alias];
    if (Object.keys(saved).length) bottom += heights[card.alias];
  }
  const columns = new Map();
  for (const card of cards) {
    const { col } = positions[card.alias];
    if (!columns.has(col)) columns.set(col, []);
    columns.get(col).push(card.alias);
  }
  for (const aliases of columns.values()) {
    aliases.sort((a, b) => positions[a].row - positions[b].row || (a === pinned ? -1 : b === pinned ? 1 : 0));
    let next = 0;
    for (const alias of aliases) {
      positions[alias].row = Math.max(positions[alias].row, next);
      next = positions[alias].row + heights[alias];
    }
  }
  // Compact column numbers so empty model columns disappear.
  const used = [...new Set(Object.values(positions).map(p => p.col))].sort((a, b) => a - b);
  for (const position of Object.values(positions)) position.col = used.indexOf(position.col);
  return { positions, heights, modelColumns: Math.max(1, used.length) };
}

export function sheetKey(model, formulation) {
  return `multifidelity:sheet:v1:${JSON.stringify([model, formulation])}`;
}
export function loadSheetLayout(key, storage) {
  try { const saved = JSON.parse((storage ?? globalThis.localStorage).getItem(key) ?? '{}'); return saved && typeof saved === 'object' ? saved : {}; }
  catch { return {}; }
}
export function saveSheetLayout(key, layout, storage) {
  try { (storage ?? globalThis.localStorage).setItem(key, JSON.stringify(layout)); }
  catch { /* Storage may be unavailable; the layout still works for this session. */ }
}
