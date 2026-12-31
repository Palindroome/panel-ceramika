import { DemoBar } from "@/demo/demo-bar";

/** Only a route file in demo mode, so the bar reaches every screen without touching the real layout. */
export default function DemoTemplate({ children }: { children: React.ReactNode }) {
  return (
    <>
      <DemoBar />
      {children}
    </>
  );
}
