export default function PeopleLoading() {
  return (
    <main
      className="fixed inset-0 flex items-center justify-center overflow-hidden font-sans text-white"
      style={{
        background:
          "linear-gradient(180deg, #5a5f66 0%, #353940 45%, #17191d 100%)",
      }}
    >
      <div className="flex flex-col items-center gap-3">
        <span
          aria-hidden="true"
          className="size-6 animate-spin rounded-full border-2 border-white/20 border-t-white/80 motion-reduce:animate-none"
        />
        <p className="text-[11px] font-medium tracking-[0.2em] text-white/50 uppercase">
          Entering the space…
        </p>
      </div>
    </main>
  );
}
