import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { OrvButton, OrvaneMark } from "@/components/orv";

const Context = createContext({
  existingIncidentId: false,
  start: (_source: string, _options?: { fresh: boolean }) => {},
});
export const useDemoStart = () => useContext(Context);
export function DemoProvider({ children }: { children: ReactNode }) {
  const [returning, setReturning] = useState(false);
  const [visitor, setVisitor] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  useEffect(() => {
    try {
      setReturning(Boolean(localStorage.getItem("runway:operator")));
    } catch {}
  }, []);
  function start(_source: string, options?: { fresh: boolean }) {
    if (returning && !options?.fresh) return router.push("/workspace");
    setVisitor("");
    dialog.current?.showModal();
  }
  return (
    <Context.Provider value={{ existingIncidentId: returning, start }}>
      {children}
      <dialog
        ref={dialog}
        className="start-dialog orv-sq orv-sq-22"
        aria-labelledby="start-title"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const name = String(
              new FormData(e.currentTarget).get("name") ?? "",
            ).trim();
            if (!name) return;
            try {
              localStorage.setItem("runway:operator", name);
              localStorage.removeItem("runway:session:v1");
            } catch {}
            setReturning(true);
            dialog.current?.close();
            router.push("/workspace");
          }}
        >
          <span className="grid size-10 place-items-center orv-sq orv-sq-12 bg-orv-info-bg">
            <OrvaneMark size={20} />
          </span>
          <h2 id="start-title" className="t-title-m mt-5">
            What should we call you?
          </h2>
          <label className="sr-only" htmlFor="demo-name">
            Your name
          </label>
          <input
            className="control mt-5"
            id="demo-name"
            name="name"
            value={visitor}
            onChange={(e) => setVisitor(e.target.value)}
            placeholder="Your name"
            autoFocus
            required
            pattern=".*\S.*"
            autoComplete="given-name"
            maxLength={60}
          />
          <div className="mt-6 flex justify-end gap-2">
            <OrvButton
              size="sm"
              variant="secondary"
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </OrvButton>
            <OrvButton size="sm" type="submit" disabled={!visitor.trim()}>
              Start the demo
            </OrvButton>
          </div>
        </form>
      </dialog>
    </Context.Provider>
  );
}
export function StartDemoButton({
  children,
  source,
  className,
}: {
  children: ReactNode;
  source: string;
  className?: string;
}) {
  const demo = useDemoStart();
  return (
    <span className={`relative inline-flex ${className ?? ""}`}>
      <OrvButton className="w-full" onClick={() => demo.start(source)}>
        {demo.existingIncidentId ? "Continue your demo" : children}
      </OrvButton>
    </span>
  );
}
