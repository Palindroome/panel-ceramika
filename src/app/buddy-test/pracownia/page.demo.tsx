"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import PracowniaLayout from "@/app/pracownia/layout";
import { BuddyPanel } from "@/components/buddy-panel";
import { usePerson } from "@/demo/person";

export default function BuddyPanelTest() {
  const person = usePerson();
  const router = useRouter();
  const otherRole = !!person && person.role !== "owner";

  useEffect(() => {
    if (otherRole) router.replace("/buddy-test/");
  }, [otherRole, router]);

  if (!person?.token || otherRole) return null;
  return <PracowniaLayout><BuddyPanel token={person.token} /></PracowniaLayout>;
}
