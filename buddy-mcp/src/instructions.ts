// How a member does things in the panel. Written from the actual screens; update together with them.
export const TASKS = ["add_work", "submit_firing", "pick_up_work", "report_lost_work", "delete_work", "sign_up_workshop", "publish_in_gallery", "pay_bill", "change_password", "edit_account"] as const;
export type Task = (typeof TASKS)[number];

type Guide = { title: string; path: string; steps: string[]; note?: string };

export const GUIDES: Record<Task, Guide> = {
  add_work: {
    title: "Dodawanie nowej pracy",
    path: "/czlonek",
    steps: ["Otwórz „Moje prace”.", "Kliknij „Nowa praca”.", "Wybierz, co robisz i jaką metodą.", "Wpisz ilość gliny pobranej z pracowni albo zaznacz, że masz własną.", "Kliknij „Zacznij tworzyć”."],
  },
  submit_firing: {
    title: "Zgłaszanie pracy do wypału",
    path: "/czlonek",
    steps: ["Zważ pracę w pracowni i zrób jej zdjęcie na wadze.", "Otwórz „Moje prace” i znajdź kartę pracy.", "Kliknij „Zgłoś do 1. wypału” albo, przy odebranym biskwicie, „Zgłoś do 2. wypału”.", "Dodaj zdjęcie i wpisz wagę. Przy 2. wypale zaznacz użyte szkliwa.", "Zaznacz ASAP, jeśli zależy Ci na czasie (jest dopłata).", "Sprawdź kwotę i kliknij „Wstaw do pieca”."],
    note: "Praca musi być najpierw dodana w „Moje prace”.",
  },
  pick_up_work: {
    title: "Oznaczanie odebranej pracy",
    path: "/czlonek",
    steps: ["Otwórz „Moje prace”.", "Przy pracy gotowej do odbioru kliknij „Odebrałam z półki”."],
  },
  report_lost_work: {
    title: "Zgłaszanie zaginionej pracy",
    path: "/czlonek",
    steps: ["Otwórz „Moje prace”.", "Na karcie pracy gotowej do odbioru kliknij „Nie mogę znaleźć pracy na półce”.", "Pracownia dostanie zgłoszenie i poszuka pracy."],
  },
  delete_work: {
    title: "Usuwanie pracy",
    path: "/czlonek",
    steps: ["Otwórz „Moje prace”.", "Na karcie pracy kliknij ikonę kosza i potwierdź."],
    note: "Można usunąć tylko pracę, która nie była jeszcze zgłoszona do 1. wypału. Tego nie da się cofnąć.",
  },
  sign_up_workshop: {
    title: "Zapisy na warsztaty",
    path: "/czlonek/warsztaty",
    steps: ["Otwórz „Warsztaty”.", "Wybierz termin i kliknij „Zapisz się”."],
    note: "Płatność na miejscu albo przelewem do pracowni.",
  },
  publish_in_gallery: {
    title: "Publikowanie pracy w galerii",
    path: "/czlonek/galeria",
    steps: ["Otwórz „Galeria i outlet”.", "Kliknij „Opublikuj pracę”.", "Wpisz tytuł i dodaj zdjęcie (opcjonalnie).", "Jeśli chcesz ją sprzedać, zaznacz sprzedaż i podaj cenę.", "Kliknij „Opublikuj”."],
  },
  pay_bill: {
    title: "Opłacenie rachunku",
    path: "/czlonek/rachunek",
    steps: ["Otwórz „Rachunek” i sprawdź kwotę „Do zapłaty”.", "Zapłać bezpośrednio w pracowni.", "Pracownia oznaczy pozycje jako opłacone."],
    note: "W panelu nie ma płatności, a członek nie może sam oznaczyć rachunku jako opłaconego. O sposób płatności zapytaj pracownię.",
  },
  change_password: {
    title: "Zmiana hasła",
    path: "/konto",
    steps: ["Otwórz „Moje konto”.", "W części „Zmiana hasła” wpisz dwa razy nowe hasło (minimum 6 znaków).", "Kliknij „Zmień hasło”."],
  },
  edit_account: {
    title: "Zmiana danych konta",
    path: "/konto",
    steps: ["Otwórz „Moje konto”.", "Zmień imię i nazwisko, telefon albo zdjęcie profilowe.", "Kliknij „Zapisz dane”."],
  },
};
