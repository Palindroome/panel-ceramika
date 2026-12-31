import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Pasek nad ekranem testowym: wybór zmyślonej osoby i przejście do drugiego ekranu. */
export function DemoBar<T extends { label: string }>({ label, options, value, onChange, link }: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (option: T) => void;
  link: { href: string; label: string };
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-secondary px-4 py-2 text-sm text-secondary-foreground">
      <span className="flex items-center gap-1.5 font-medium"><FlaskConical className="size-4" /> Ekran testowy, dane zmyślone</span>
      <div className="flex min-w-0 items-center gap-2">
        <Label htmlFor="demo-osoba">{label}</Label>
        <Select value={value.label} onValueChange={(v) => { const option = options.find((o) => o.label === v); if (option) onChange(option); }}>
          <SelectTrigger id="demo-osoba" size="sm" className="min-w-0 bg-background"><SelectValue /></SelectTrigger>
          <SelectContent>
            {options.map((o) => <SelectItem key={o.label} value={o.label}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <Link href={link.href} className="underline underline-offset-2 sm:ml-auto">{link.label}</Link>
    </div>
  );
}
