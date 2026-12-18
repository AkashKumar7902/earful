// OpenUI mounts its Inspect button on the page in development, on the stage's lower right corner. This says it is already
// there, so it never mounts. It must be imported before @openuidev/react-lang.
(globalThis as Record<symbol, unknown>)[Symbol.for("openui.devtools.autoMount")] = true;
export {};
