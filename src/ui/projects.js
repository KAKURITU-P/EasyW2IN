import { t } from "../lib/i18n.js";
import { button, confirmDialog, el, formatDate, promptText } from "./dom.js";

export function mount(container, ctx) {
  let disposed = false;
  const list = el("div", { class: "project-grid" });
  const empty = el("p", { class: "empty-note", text: t("projects.empty") });
  const fileInput = el("input", { type: "file", accept: ".ew2in,.zip,application/zip", class: "sr-only" });

  async function render() {
    if (disposed) return;
    const projects = await ctx.app.listProjects();
    list.replaceChildren();
    empty.hidden = projects.length > 0;
    for (const project of projects) {
      const current = project.id === ctx.app.currentProjectId();
      list.append(
        el("article", { class: `project-card${current ? " is-current" : ""}` },
          el("div", { class: "project-card-head" },
            el("h3", { text: project.name }),
            current ? el("span", { class: "badge", text: t("common.open") }) : null,
          ),
          el("p", { class: "muted", text: `${project.export?.packageId || ""} · ${project.export?.version || ""}` }),
          el("p", { class: "muted small", text: t("projects.savedAt", { date: formatDate(project.updatedAt, ctx.language) }) }),
          el("div", { class: "card-actions" },
            button(t("common.open"), () => ctx.app.openProject(project.id), "primary"),
            button(t("common.rename"), async () => {
              const name = await promptText({ title: t("common.rename"), label: t("common.name"), value: project.name });
              if (name && name.trim()) {
                await ctx.app.renameProject(project.id, name.trim());
                render();
              }
            }, "secondary"),
            button(t("common.duplicate"), async () => {
              await ctx.app.duplicateProject(project.id);
              render();
            }, "secondary"),
            button(t("projects.export"), () => ctx.app.exportProjectFile(project.id), "secondary"),
            button(t("common.delete"), async () => {
              const ok = await confirmDialog({ title: t("common.delete"), message: t("projects.deleteConfirm"), confirmLabel: t("common.delete"), danger: true });
              if (ok) {
                await ctx.app.deleteProject(project.id);
                render();
              }
            }, "danger"),
          ),
        ),
      );
    }
  }

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file) return;
    try {
      await ctx.app.importProjectFile(file);
    } catch (error) {
      ctx.toast(t("toast.error", { message: error.message }), "error");
    }
  });

  container.append(
    el("section", { class: "view" },
      el("header", { class: "view-head" },
        el("div", {},
          el("h1", { text: t("projects.title") }),
          el("p", { class: "muted", text: t("projects.storage") }),
        ),
        el("div", { class: "row-actions" },
          button(t("projects.import"), () => fileInput.click(), "secondary"),
          button(t("projects.new"), async () => {
            const name = await promptText({ title: t("projects.new"), label: t("common.name"), value: "My Input" });
            if (name && name.trim()) {
              const project = await ctx.app.createProject(name.trim());
              if (project) render();
            }
          }, "primary"),
        ),
      ),
      empty,
      list,
      fileInput,
    ),
  );
  render();
  return () => { disposed = true; };
}
