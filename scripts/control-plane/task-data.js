'use strict';

// Shared planning/execution data semantics. These functions do not dispatch,
// create grants, read environment variables or load executable expressions.
const RESERVED = new Set(['__proto__', 'prototype', 'constructor']);
const NUMERIC = new Set(['number', 'integer']);
const SCALAR = new Set(['string', 'number', 'integer', 'boolean', 'null']);
function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function has(object, key) { return Object.prototype.hasOwnProperty.call(object, key); }

function isSafeRelativePath(value) {
  return typeof value === 'string' && value.length > 0 && !/[\\\x00-\x1f\x7f]/.test(value)
    && !value.startsWith('/') && !/^[a-z]:/i.test(value) && !/%(?:2e|2f|5c|00)/i.test(value)
    && !value.split('/').some((part, index, parts) => part === '.' || part === '..' || part === '' && index !== parts.length - 1);
}

/** @req TASK-1024 002:FR-004 */
function copyJson(value) {
  let nodes = 0;
  let bytes = 0;
  const active = new WeakSet();
  const visit = (item, depth) => {
    if (++nodes > 10000 || depth > 32) fail('TASK_DATA_LIMIT', 'task data exceeds its structural limit');
    if (item === null || typeof item === 'boolean') return item;
    if (typeof item === 'number' && Number.isFinite(item)) return item;
    if (typeof item === 'string') {
      bytes += Buffer.byteLength(item);
      if (bytes > 1024 * 1024) fail('TASK_DATA_LIMIT', 'task strings exceed one MiB');
      return item;
    }
    if (!item || typeof item !== 'object' || active.has(item)) fail('TASK_DATA_INVALID', 'task data must be finite, acyclic JSON');
    const array = Array.isArray(item);
    if (![null, array ? Array.prototype : Object.prototype].includes(Object.getPrototypeOf(item))) fail('TASK_DATA_INVALID', 'task data must contain only plain JSON objects');
    const descriptors = Object.getOwnPropertyDescriptors(item);
    if (Object.getOwnPropertySymbols(item).length) fail('TASK_DATA_INVALID', 'task data cannot contain symbol properties');
    const result = array ? [] : {};
    active.add(item);
    for (const key of Object.keys(descriptors)) {
      if (array && key === 'length') continue;
      const descriptor = descriptors[key];
      if (RESERVED.has(key) || !descriptor.enumerable || !has(descriptor, 'value')
          || (array && !/^(0|[1-9][0-9]*)$/.test(key))) fail('TASK_DATA_INVALID', 'task data cannot contain accessors, reserved keys or non-JSON properties');
      bytes += Buffer.byteLength(key);
      if (bytes > 1024 * 1024) fail('TASK_DATA_LIMIT', 'task data exceeds one MiB');
      result[key] = visit(descriptor.value, depth + 1);
    }
    if (array && (result.length !== item.length || Object.keys(result).length !== item.length)) fail('TASK_DATA_INVALID', 'sparse arrays are not task data');
    active.delete(item);
    return result;
  };
  return visit(value, 0);
}

function compatible(source, target) { return source === target || source === 'integer' && target === 'number'; }
function matches(value, type) {
  if (type === 'null') return value === null;
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
  if (type === 'integer') return Number.isSafeInteger(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === type;
}

function checkedDeclarations(declarations) {
  const result = copyJson(declarations);
  if (!Array.isArray(result)) fail('TASK_DATA_DECLARATION_INVALID', 'task values need typed declarations');
  const names = new Set();
  for (const item of result) {
    if (!item || typeof item !== 'object' || !/^[a-z][a-z0-9_]{0,63}$/.test(item.name || '')
        || RESERVED.has(item.name) || names.has(item.name)
        || !['string', 'number', 'integer', 'boolean', 'object', 'array', 'null'].includes(item.type)) fail('TASK_DATA_DECLARATION_INVALID', 'task value names/types must be declared uniquely');
    names.add(item.name);
  }
  return result;
}

function conditionTypes(condition, declarations) {
  const types = new Map(checkedDeclarations(declarations).map((item) => [item.name, item.type]));
  let nodes = 0;
  const operandType = (operand) => {
    if (!operand || typeof operand !== 'object' || Array.isArray(operand) || Object.keys(operand).length !== 1) fail('TASK_CONDITION_INVALID', 'condition operand needs exactly one input, length_of or literal');
    if (has(operand, 'literal')) {
      const value = operand.literal;
      if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) fail('TASK_CONDITION_INVALID', 'condition literals must be JSON scalars');
      return value === null ? 'null' : typeof value;
    }
    const name = has(operand, 'input') ? operand.input : operand.length_of;
    if ((!has(operand, 'input') && !has(operand, 'length_of')) || !types.has(name)) fail('TASK_CONDITION_INPUT_UNKNOWN', `condition input '${name}' is not declared`);
    const type = types.get(name);
    if (has(operand, 'length_of')) {
      if (!['string', 'array'].includes(type)) fail('TASK_CONDITION_TYPE_MISMATCH', 'length_of needs a string or array input');
      return 'integer';
    }
    return type;
  };
  const inspect = (node, depth) => {
    if (++nodes > 256 || depth > 16 || !node || typeof node !== 'object' || Array.isArray(node)) fail('TASK_CONDITION_INVALID', 'condition is not a bounded typed expression');
    const keys = Object.keys(node).sort().join(',');
    if (node.op === 'all' || node.op === 'any') {
      if (keys !== 'args,op' || !Array.isArray(node.args) || !node.args.length || node.args.length > 32) fail('TASK_CONDITION_INVALID', 'all/any need one to 32 expressions');
      node.args.forEach((child) => inspect(child, depth + 1));
    } else if (node.op === 'not') {
      if (keys !== 'arg,op') fail('TASK_CONDITION_INVALID', 'not needs one expression');
      inspect(node.arg, depth + 1);
    } else {
      if (keys !== 'left,op,right' || !['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains'].includes(node.op)) fail('TASK_CONDITION_INVALID', 'unsupported condition operator or fields');
      const left = operandType(node.left);
      const right = operandType(node.right);
      if (['gt', 'gte', 'lt', 'lte'].includes(node.op)) {
        if (!NUMERIC.has(left) || !NUMERIC.has(right)) fail('TASK_CONDITION_TYPE_MISMATCH', 'ordered comparison requires numeric operands');
      } else if (node.op === 'contains') {
        if (!(left === 'string' && right === 'string') && !(left === 'array' && SCALAR.has(right))) fail('TASK_CONDITION_TYPE_MISMATCH', 'contains needs string/string or array/scalar operands');
      } else if (!SCALAR.has(left) || !SCALAR.has(right) || !(compatible(left, right) || compatible(right, left))) {
        fail('TASK_CONDITION_TYPE_MISMATCH', 'equality requires compatible scalar operands');
      }
    }
  };
  inspect(condition, 0);
}

/** @req TASK-1024 002:FR-004 */
function validateTaskData(tasks, requestInputs = []) {
  const diagnostics = [];
  const add = (code, taskId, message) => diagnostics.push({ code, path: `/tasks/${taskId || 'request_inputs'}`, message });
  const unique = (items, taskId, label) => {
    const names = new Set();
    for (const item of items) {
      if (names.has(item.name) || RESERVED.has(item.name)) add('TASK_DATA_NAME_INVALID', taskId, `${label} names must be unique and non-reserved: ${item.name}`);
      names.add(item.name);
    }
  };
  unique(requestInputs, null, 'request input');
  const byId = new Map(tasks.map((task) => [task.task_id, task]));
  const requests = new Map(requestInputs.map((item) => [item.name, item.type]));
  for (const task of tasks) {
    unique(task.inputs, task.task_id, 'input');
    unique(task.outputs, task.task_id, 'output');
    const ancestors = new Set();
    const pending = [...task.depends_on];
    while (pending.length) {
      const id = pending.pop();
      if (ancestors.has(id)) continue;
      ancestors.add(id);
      pending.push(...(byId.get(id)?.depends_on || []));
    }
    for (const input of task.inputs) {
      let sourceType;
      if (input.source.kind === 'request') {
        sourceType = requests.get(input.source.name);
        if (!sourceType) add('TASK_INPUT_SOURCE_UNKNOWN', task.task_id, `request input '${input.source.name}' is not declared`);
      } else {
        const producer = byId.get(input.source.task_id);
        const output = producer?.outputs.find((item) => item.name === input.source.output);
        if (!producer || !output) add('TASK_INPUT_PRODUCER_UNKNOWN', task.task_id, `no declared output ${input.source.task_id}.${input.source.output}`);
        if (input.source.task_id === task.task_id || !ancestors.has(input.source.task_id)) add('TASK_INPUT_DEPENDENCY_MISSING', task.task_id, 'input producer must be an explicit predecessor in the dependency graph');
        sourceType = output?.type;
      }
      if (sourceType && !compatible(sourceType, input.type)) add('TASK_INPUT_TYPE_MISMATCH', task.task_id, `${sourceType} cannot supply ${input.type} input '${input.name}'`);
    }
    if (task.condition !== undefined) {
      try { conditionTypes(task.condition, task.inputs); }
      catch (error) { add(error.code || 'TASK_CONDITION_INVALID', task.task_id, error.message); }
    }
  }
  return diagnostics;
}

/** @req TASK-1024 001:FR-001 */
function validateValues(declarations, value) {
  declarations = checkedDeclarations(declarations);
  const result = copyJson(value);
  if (!result || typeof result !== 'object' || Array.isArray(result)) fail('TASK_VALUES_INVALID', 'named task values must be an object');
  const names = new Set(declarations.map((item) => item.name));
  if (Object.keys(result).some((name) => !names.has(name))) fail('TASK_VALUE_UNDECLARED', 'task values contain an undeclared field');
  for (const item of declarations) {
    if (!has(result, item.name)) fail('TASK_VALUE_MISSING', `missing value '${item.name}'`);
    if (!matches(result[item.name], item.type)) fail('TASK_VALUE_TYPE_MISMATCH', `value '${item.name}' must be ${item.type}`);
  }
  return result;
}

/** @req TASK-1024 001:FR-001 */
function resolveTaskInputs(task, { requestValues = {}, taskOutputs = {} } = {}) {
  task = copyJson(task);
  checkedDeclarations(task.inputs);
  const context = copyJson({ requestValues, taskOutputs });
  const values = {};
  for (const input of task.inputs) {
    const source = input.source;
    const keys = source && typeof source === 'object' && !Array.isArray(source) ? Object.keys(source).sort().join(',') : '';
    const validName = (value) => typeof value === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(value) && !RESERVED.has(value);
    if (!(source?.kind === 'request' && keys === 'kind,name' && validName(source.name))
        && !(source?.kind === 'task' && keys === 'kind,output,task_id' && /^T[0-9]{3,6}$/.test(source.task_id) && validName(source.output))) fail('TASK_INPUT_SOURCE_INVALID', 'task input source must be an exact typed request or task-output reference');
    const producer = input.source.kind === 'request' ? context.requestValues : context.taskOutputs[input.source.task_id];
    const key = input.source.kind === 'request' ? input.source.name : input.source.output;
    if (!producer || !has(producer, key)) fail('TASK_VALUE_MISSING', `missing producer value for '${input.name}'`);
    values[input.name] = producer[key];
  }
  return validateValues(task.inputs, values);
}

/** @req TASK-1024 001:FR-001 */
function evaluateCondition(condition, values, declarations) {
  const expression = copyJson(condition);
  const inputs = validateValues(declarations, values);
  conditionTypes(expression, declarations);
  const operand = (item) => has(item, 'literal') ? item.literal : has(item, 'input') ? inputs[item.input] : inputs[item.length_of].length;
  const evaluate = (node) => {
    if (node.op === 'all') return node.args.every(evaluate);
    if (node.op === 'any') return node.args.some(evaluate);
    if (node.op === 'not') return !evaluate(node.arg);
    const left = operand(node.left);
    const right = operand(node.right);
    switch (node.op) {
      case 'eq': return left === right;
      case 'ne': return left !== right;
      case 'gt': return left > right;
      case 'gte': return left >= right;
      case 'lt': return left < right;
      case 'lte': return left <= right;
      case 'contains': return left.includes(right);
      default: return fail('TASK_CONDITION_INVALID', 'unsupported condition operator');
    }
  };
  return evaluate(expression);
}

module.exports = { copyJson, isSafeRelativePath, validateTaskData, validateValues, resolveTaskInputs, evaluateCondition };
