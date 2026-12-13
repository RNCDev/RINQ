import { PERMISSIONS } from "@/lib/permissions";

/** Name, description, category and the permission checklist. Used by New role and the role page. */
export function RoleFields({ name = "", description = "", category = "", permissions = [], categories, locked = [] }: {
  name?: string; description?: string; category?: string; permissions?: string[]; categories: string[]; locked?: string[];
}) {
  return (
    <>
      <div className="grid grid--2">
        <label className="rq-field">
          <span className="rq-field__label">Name</span>
          <input className="rq-input" name="name" defaultValue={name} required maxLength={60} placeholder="e.g. Snack bar lead" />
        </label>
        <label className="rq-field">
          <span className="rq-field__label">Category</span>
          <input className="rq-input" name="category" defaultValue={category} maxLength={40} list="role-categories" placeholder="e.g. staff" />
          <span className="rq-field__hint">Only sorts the list. It doesn&apos;t grant anything.</span>
          <datalist id="role-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
      </div>
      <label className="rq-field">
        <span className="rq-field__label">Description</span>
        <input className="rq-input" name="description" defaultValue={description} maxLength={300} placeholder="What this person does for the club" />
      </label>
      <fieldset className="perms">
        <legend className="rq-field__label">What this role may do</legend>
        {PERMISSIONS.map((p) => (
          <label key={p.key} className="perm">
            <input type="checkbox" name="permission" value={p.key} defaultChecked={permissions.includes(p.key)} disabled={locked.includes(p.key)} />
            {locked.includes(p.key) && <input type="hidden" name="permission" value={p.key} />}
            <span>
              <strong>{p.label}</strong>
              <span className="small muted"> · {p.description}{p.scopable ? " It can be limited to a team or division." : " Counts only when held for the whole club."}</span>
              {locked.includes(p.key) && <span className="small muted"> Always on for this role.</span>}
            </span>
          </label>
        ))}
      </fieldset>
    </>
  );
}
