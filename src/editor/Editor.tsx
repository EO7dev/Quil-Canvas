import { useEditor } from "./useEditor";
import { Canvas } from "../canvas/Canvas";
import { Inspector } from "./Inspector";
import { Toolbar } from "./Toolbar";

export function Editor({ initial }: { initial: string }) {
  const session = useEditor(initial);
  return (
    <>
      <Toolbar session={session} />
      <main>
        <Canvas session={session} />
        <Inspector session={session} />
      </main>
    </>
  );
}
