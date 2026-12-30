import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { Recipe, RecipeCreate, RecipeList } from "../../../data/contract";

const api = createClient();
type Surface = "create" | "edit" | "delete";
type Navigation = { number: number; size: number };
export type Draft = { name: string; title: string; file: string; vendor: string };
export type Field = keyof Draft;
const empty = (): Draft => ({ name: "", title: "", file: "", vendor: "" });
const initial = { number: 1, size: 25 };
export const recipePermissionMessage = "Only administrators can change recipes.";
export function validate(draft: Draft) {
  const errors: Partial<Record<Field, string[]>> = {};
  if (!/^[a-z][a-z0-9-]*$/.test(draft.name)) errors.name = ["Start with a lowercase letter; use lowercase letters, digits and dashes."];
  if (!draft.title.trim()) errors.title = ["Enter a title."];
  if (!draft.file.trim()) errors.file = ["Enter a recipe file."];
  if (draft.vendor && !/^[0-9a-f]{4}$/.test(draft.vendor)) errors.vendor = ["Enter four lowercase hexadecimal digits."];
  return errors;
}
export function useRecipes() {
  const [page, setPage] = useState<RecipeList>(); const [admin, setAdmin] = useState(false);
  const [nav, setNav] = useState<Navigation>(initial); const current = useRef(initial); const tokens = useRef<string[]>([]);
  const request = useRef<AbortController | null>(null); const busy = useRef(false); const generation = useRef(0);
  const createKeys = useRef(new Map<string, string>());
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [surface, setSurface] = useState<Surface>(); const [selected, setSelected] = useState<Recipe>();
  const [draft, setDraft] = useState<Draft>(empty); const [etag, setEtag] = useState<string>(); const [latest, setLatest] = useState<string>();
  const [deleteReview, setDeleteReview] = useState(false);
  const [pending, setPending] = useState(false); const [notice, setNotice] = useState(""); const [fields, setFields] = useState<Partial<Record<Field, string[]>>>({});
  const load = useCallback(async (navigation: Navigation) => {
    request.current?.abort(); const controller = new AbortController(); request.current = controller; setLoading(true); setError("");
    try {
      const [session, result] = await Promise.all([api.getSession(controller.signal), api.listRecipes({ page_size: navigation.size, page_token: tokens.current[navigation.number - 2], order_by: "name asc" }, controller.signal)]);
      if (controller.signal.aborted) return;
      setAdmin(session.is_admin); setPage(result); setNav(navigation); current.current = navigation; return result;
    } catch (e) { if (!controller.signal.aborted) { setPage(undefined); setError(e instanceof Error ? e.message : "Could not load recipes."); } }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => { void load(initial); return () => { request.current?.abort(); generation.current++; }; }, [load]);
  const open = async (kind: Surface, recipe?: Recipe) => {
    if (!admin || busy.current) return;
    const version = ++generation.current; setSurface(kind); setSelected(recipe); setDraft(empty()); setEtag(recipe?.etag); setLatest(undefined); setNotice(""); setFields({});
    setDeleteReview(false);
    if (kind === "create") createKeys.current.clear();
    if (kind === "edit" && recipe) {
      setPending(true);
      try { const result = await api.getRecipeFile({ recipe: recipe.id }); if (generation.current !== version) return; setDraft({ ...empty(), file: result.file }); setEtag(result.etag); if (!result.etag) setNotice("The file has no version. Close and reopen it before saving."); }
      catch { if (generation.current === version) setNotice("Could not load the recipe file. Close and try again."); }
      finally { if (generation.current === version) setPending(false); }
    }
  };
  const edit = (field: Field, value: string) => { setDraft(d => ({ ...d, [field]: value })); setFields(f => ({ ...f, [field]: undefined })); };
  const submit = async () => {
    if (!admin || busy.current || pending || !surface || (surface !== "create" && (!selected || !etag))) return;
    if (surface === "create") {
      const errors = validate(draft);
      if (Object.keys(errors).length) { setFields(errors); return; }
    }
    busy.current = true; setPending(true); setNotice(""); setFields({});
    setDeleteReview(false);
    let createBody: string | undefined;
    try {
      if (surface === "create" || surface === "delete") {
        const session = await api.getSession();
        if (!session.is_admin) {
          setAdmin(false);
          setNotice(recipePermissionMessage);
          return;
        }
      }
      if (surface === "create") {
        const payload: RecipeCreate = {
          name: draft.name, title: draft.title, file: draft.file,
          ...(draft.vendor ? { suggest_pci_vendor: draft.vendor } : {}),
        };
        createBody = JSON.stringify(payload);
        const key = createKeys.current.get(createBody) ?? crypto.randomUUID();
        createKeys.current.set(createBody, key);
        await api.createRecipe({ ...payload, idempotency_key: key });
        createKeys.current.clear();
      } else if (surface === "edit" && selected) await api.setRecipeFile({ recipe: selected.id, etag, file: draft.file });
      else if (selected) await api.deleteRecipe({ recipe: selected.id, etag });
      setSurface(undefined); setSelected(undefined); await load(current.current);
    } catch (e) {
      if (e instanceof ApiError && e.status === 412 && selected) {
        setEtag(undefined);
        if (surface === "edit") {
          try { const fresh = await api.getRecipeFile({ recipe: selected.id }); setEtag(fresh.etag); setLatest(fresh.file); setNotice(fresh.etag ? "This file changed. Review the latest saved file and your draft before saving again." : "Could not obtain the current version. Close and reopen before saving."); }
          catch { setNotice("The file changed, but the latest file could not be loaded. Close and reopen before saving."); }
        } else {
          const result = await load(current.current);
          const fresh = result?.items.find(item => item.id === selected.id);
          if (fresh) setSelected(fresh);
          setEtag(fresh?.etag);
          setDeleteReview(!!fresh?.etag);
          setNotice(fresh?.etag
            ? "This recipe changed. Review the current details before confirming again."
            : "Could not refresh this recipe. Close and reopen before deleting.");
        }
      } else if (createBody && e instanceof ApiError && e.code === "IDEMPOTENCY_KEY_REUSED") {
        createKeys.current.delete(createBody);
        setNotice("This request key was already used. Review your draft and submit again.");
      } else if ((surface === "create" || surface === "delete") && e instanceof ApiError && e.status === 403) {
        setAdmin(false);
        setNotice(recipePermissionMessage);
      } else if (surface === "create" && e instanceof ApiError && (e.status === 400 || e.status === 422)) {
        const fieldNames: Record<string, Field | undefined> = { "/name": "name", "/title": "title", "/file": "file", "/suggest_pci_vendor": "vendor" };
        const errors: Partial<Record<Field, string[]>> = {};
        for (const violation of e.violations) {
          const field = fieldNames[violation.field ?? ""];
          if (field) (errors[field] ??= []).push(violation.message);
        }
        setFields(errors);
        setNotice("The server rejected the recipe. Review your draft and submit again.");
      } else if (surface === "edit" && e instanceof ApiError && e.status === 422) {
        const messages = e.violations.map(v => v.message); setFields({ file: messages.length ? messages : ["The file could not be parsed."] }); setNotice("The server rejected the recipe. Review the errors beside the file.");
      } else if (e instanceof ApiError && e.status === 409) setNotice(surface === "create" ? "A recipe with this name already exists. Review your draft." : "The server refused to delete this recipe. It may be in use.");
      else if (surface === "delete") {
        setEtag(undefined);
        setNotice("Could not confirm deletion. Close and refresh the catalog before trying again.");
      } else setNotice(e instanceof ApiError && e.status === 403 ? recipePermissionMessage : "The request could not be completed. Your draft is preserved.");
    } finally { busy.current = false; setPending(false); }
  };
  return { page, admin, nav, loading, error, surface, selected, draft, etag, latest, deleteReview, pending, notice, fields, open, edit, submit,
    close: () => { generation.current++; createKeys.current.clear(); setSurface(undefined); setSelected(undefined); setNotice(""); setPending(false); }, refresh: () => void load(current.current),
    resize: (size: number) => { tokens.current = []; void load({ size, number: 1 }); },
    previous: () => { if (current.current.number > 1) { tokens.current.pop(); void load({ ...current.current, number: current.current.number - 1 }); } },
    next: () => { if (page?.next_page_token) { tokens.current.push(page.next_page_token); void load({ ...current.current, number: current.current.number + 1 }); } } };
}
