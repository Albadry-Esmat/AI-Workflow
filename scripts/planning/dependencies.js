'use strict';

function inspectDependencies(tasks) {
  const nodes = new Map(tasks.map((task) => [task.task_id, task]));
  const indegree = new Map([...nodes.keys()].map((id) => [id, 0]));
  const dependents = new Map([...nodes.keys()].map((id) => [id, []]));
  const diagnostics = [];
  for (const task of nodes.values()) for (const dependency of task.depends_on) {
    if (!nodes.has(dependency)) {
      diagnostics.push({ code: 'TASK_DEPENDENCY_UNKNOWN', path: `/tasks/${task.task_id}/depends_on`, message: `task ${task.task_id} depends on missing task ${dependency}` });
      continue;
    }
    indegree.set(task.task_id, indegree.get(task.task_id) + 1);
    dependents.get(dependency).push(task.task_id);
  }
  const ready = [...indegree].filter(([, count]) => count === 0).map(([id]) => id).sort();
  const topologicalOrder = [];
  while (ready.length) {
    const id = ready.shift();
    topologicalOrder.push(id);
    for (const child of dependents.get(id).sort()) {
      indegree.set(child, indegree.get(child) - 1);
      if (indegree.get(child) === 0) { ready.push(child); ready.sort(); }
    }
  }
  if (topologicalOrder.length !== nodes.size) diagnostics.push({ code: 'TASK_GRAPH_CYCLE', path: '/tasks', message: 'task dependencies contain a cycle' });
  return { topologicalOrder, diagnostics };
}

module.exports = { inspectDependencies };
