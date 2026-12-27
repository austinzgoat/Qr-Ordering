import { type FormEvent, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import type { OptionGroup } from "../../../shared/types.ts";
import { Icon } from "../../components/icons.tsx";
import { useI18n } from "../../i18n/index.tsx";
import { ask } from "../api.ts";
import { bodyOf, draftOf, OptionsEditor, problemOf } from "../parts/options.tsx";
import { Button, Confirm, Page } from "../parts/ui.tsx";
import { useStaff } from "../state.tsx";
import { useT } from "../text.ts";
import styles from "./EditPage.module.css";

const LIST = "/staff/menu?view=options";

export function OptionsPage() {
  const { id = "" } = useParams();
  const { me: { restaurant: { menu } } } = useStaff();
  const group = menu.groups[id];
  if (id !== "new" && !group) return <Navigate to={LIST} replace />;
  return <OptionsForm key={id} group={group} />;
}

function OptionsForm({ group }: { group?: OptionGroup }) {
  const t = useT();
  const { tr } = useI18n();
  const { run, me: { restaurant: { menu, defaultLanguage } } } = useStaff();
  const navigate = useNavigate();
  const [draft, setDraft] = useState(() => draftOf(group));
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const problem = problemOf(draft, t, defaultLanguage);
  const used = group ? Object.values(menu.items).filter((item) => item.groups.includes(group.id)) : [];

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (problem) return;
    setSaving(true);
    const body = bodyOf(draft);
    const saved = await run(() => (group ? ask("PUT", `/menu/groups/${group.id}`, body) : ask("POST", "/menu/groups", body)), group ? t("Options saved") : t("Options added. Now choose them for a dish."));
    setSaving(false);
    if (saved) void navigate(LIST);
  };

  return (
    <Page narrow title={group ? tr(group.name) : t("Add options")} note={used.length > 0 && t("Used for {dishes}", { dishes: used.map((item) => tr(item.name)).join(", ") })} actions={<Link to={LIST} className={styles.back}><Icon name="back" size={20} />{t("Menu")}</Link>}>
      <form onSubmit={(event) => void save(event)}>
        <div className={styles.alone}>
          <OptionsEditor draft={draft} onDraft={setDraft} />
          {problem && <p className={styles.soft} role="status">{problem}</p>}
        </div>

        <div className={styles.dock}>
          {group && <Button kind="danger" onClick={() => setDeleting(true)}>{t("Delete options")}</Button>}
          <Link to={LIST} className={styles.cancel}>{t("Cancel")}</Link>
          <Button kind="main" type="submit" busy={saving} disabled={Boolean(problem)}>{t("Save options")}</Button>
        </div>
      </form>
      {deleting && group && (
        <Confirm title={t("Delete {dish}?", { dish: tr(group.name) })} yes={t("Delete options")} onClose={() => setDeleting(false)} onYes={async () => {
          if (await run(() => ask("DELETE", `/menu/groups/${group.id}`), t("Options deleted"))) void navigate(LIST);
          else setDeleting(false);
        }}>
          <p>{used.length ? t("Guests can no longer choose this for {dishes}.", { dishes: used.map((item) => tr(item.name)).join(", ") }) : t("No dish uses them.")}</p>
        </Confirm>
      )}
    </Page>
  );
}
