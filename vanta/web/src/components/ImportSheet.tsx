import { Sheet } from "./Sheet";
import { ImportPanel } from "./ImportPanel";

export function ImportSheet({ open, onClose, onOpen }: { open: boolean; onClose: () => void; onOpen: (playlistId: string) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Import playlist" tall>
      <ImportPanel
        onOpen={(id) => {
          onClose();
          onOpen(id);
        }}
      />
    </Sheet>
  );
}
