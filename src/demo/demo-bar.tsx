"use client";

import { FlaskConical } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PEOPLE, switchPerson, usePerson } from "./person";

/** Pasek nad każdym ekranem w trybie testowym: wybór zmyślonej osoby. */
export function DemoBar() {
  const person = usePerson();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-secondary px-4 py-2 text-sm text-secondary-foreground">
      <div className="flex min-w-0 items-center gap-2">
        <FlaskConical className="size-4 shrink-0" />
        <Label htmlFor="demo-osoba" className="shrink-0">Jesteś jako</Label>
        <Select value={person?.label ?? ""} onValueChange={(v) => { const chosen = PEOPLE.find((p) => p.label === v); if (chosen && chosen !== person) switchPerson(chosen); }}>
          <SelectTrigger id="demo-osoba" size="sm" className="min-w-0 bg-background"><SelectValue /></SelectTrigger>
          <SelectContent className="w-auto">
            {PEOPLE.map((p) => <SelectItem key={p.label} value={p.label}>{p.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <span className="text-muted-foreground">Ekran testowy. Dane panelu są zmyślone i tylko do odczytu.</span>
    </div>
  );
}
