import { touchProject } from "./project.js";

/**
 * Project state with snapshot undo/redo and debounced autosave.
 * Assets (binary) are kept beside the history; only their metadata is undone.
 */
export class ProjectStore {
  constructor(project, assets = new Map(), { onAutosave = null, historyLimit = 100 } = {}) {
    this.project = project;
    this.assets = assets;
    this.onAutosave = onAutosave;
    this.historyLimit = historyLimit;
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = new Set();
    this.saveTimer = 0;
    this.saveState = "saved";
  }

  snapshot() {
    return structuredClone({
      name: this.project.name,
      designer: this.project.designer,
      chains: this.project.chains,
      export: this.project.export,
      assets: this.project.assets,
    });
  }

  restore(snapshot) {
    this.project.name = snapshot.name;
    this.project.designer = snapshot.designer;
    this.project.chains = snapshot.chains;
    this.project.export = snapshot.export;
    this.project.assets = snapshot.assets;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(reason = "change") {
    this.listeners.forEach((listener) => listener(this.project, reason));
  }

  setSaveState(state) {
    this.saveState = state;
    this.notify("save-state");
  }

  scheduleSave() {
    clearTimeout(this.saveTimer);
    this.setSaveState("pending");
    this.saveTimer = setTimeout(() => this.saveNow(), 600);
  }

  async saveNow() {
    clearTimeout(this.saveTimer);
    if (!this.onAutosave) return;
    try {
      await this.onAutosave(this.project, this.assets);
      this.setSaveState("saved");
    } catch (error) {
      this.setSaveState("error");
      throw error;
    }
  }

  /**
   * Mutate the project as one undoable step.
   * @param {string} label
   * @param {(project:object)=>void} mutator
   */
  update(label, mutator, { history = true } = {}) {
    const before = history ? this.snapshot() : null;
    mutator(this.project);
    touchProject(this.project);
    if (history) {
      this.undoStack.push({ label, snapshot: before });
      if (this.undoStack.length > this.historyLimit) this.undoStack.shift();
      this.redoStack = [];
    }
    this.scheduleSave();
    this.notify("update");
  }

  /** Replace state without adding history (e.g. live drag); caller commits later. */
  preview(mutator) {
    mutator(this.project);
    this.notify("preview");
  }

  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }
  undoLabel() { return this.undoStack.at(-1)?.label || ""; }
  redoLabel() { return this.redoStack.at(-1)?.label || ""; }

  undo() {
    const entry = this.undoStack.pop();
    if (!entry) return;
    this.redoStack.push({ label: entry.label, snapshot: this.snapshot() });
    this.restore(entry.snapshot);
    touchProject(this.project);
    this.scheduleSave();
    this.notify("undo");
  }

  redo() {
    const entry = this.redoStack.pop();
    if (!entry) return;
    this.undoStack.push({ label: entry.label, snapshot: this.snapshot() });
    this.restore(entry.snapshot);
    touchProject(this.project);
    this.scheduleSave();
    this.notify("redo");
  }

  reset(project, assets = new Map()) {
    this.project = project;
    this.assets = assets;
    this.undoStack = [];
    this.redoStack = [];
    this.notify("reset");
  }
}
