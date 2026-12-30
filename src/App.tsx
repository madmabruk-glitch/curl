export default function App() {
  return (
    <main className="fixed inset-0 h-screen w-screen overflow-hidden bg-[#11161d]">
      <iframe
        src="/game/index.html"
        title="Pebble and Iron curling game"
        className="h-full w-full border-0 block"
      />
    </main>
  );
}
