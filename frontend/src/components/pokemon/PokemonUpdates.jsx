import { ChevronDown, FastForward, Gamepad2, History, MessageCircle, Radio, Users } from "lucide-react";
import { useState } from "react";
import { fetchApi } from "../../utils/api";

const releases = [
  { version: "1.4", title: "Chat", icon: MessageCircle, description: "Un chat sous la console pour discuter avec les autres joueurs et se mettre d’accord sur la suite." },
  { version: "1.3", title: "Vitesse ×2", icon: FastForward, description: "La partie tourne deux fois plus vite pour tout le monde : déplacements, dialogues et combats." },
  { version: "1.2", title: "Image en direct", icon: Radio, description: "Chaque image arrive dès qu’elle change, pour un affichage plus fluide et moins de données consommées." },
  { version: "1.1", title: "Liste des joueurs", icon: Users, description: "La liste sous la console montre qui joue et qui regarde la partie, sur téléphone ou sur ordinateur." },
  { version: "1.0", title: "Première version", icon: Gamepad2, description: "La partie se joue avec la manette tactile sur mobile ou le clavier sur PC." },
];

// Avis sur les prochaines versions : rangé avec les autres retours (page Avis).
function SuggestionForm() {
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const [sending, setSending] = useState(false);

  const send = async (event) => {
    event.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    setStatus("");
    try {
      const response = await fetchApi("/api/feedback", {
        method: "POST",
        body: JSON.stringify({ text, type: "suggestion", area: "pokemon", wants_response: false }),
      });
      if (!response.ok) throw new Error();
      setText("");
      setStatus("Envoyé, merci.");
    } catch {
      setStatus("Non envoyé. Réessayer.");
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      onSubmit={send}
      className="space-y-2 self-start rounded-xl bg-slate-50 p-4"
      onKeyDown={(event) => {
        // Entrée valide le formulaire sans envoyer Start au jeu.
        if (event.key === "Enter") event.stopPropagation();
      }}
    >
      <label htmlFor="pokemon-suggestion" className="block font-semibold text-secondary">
        Un avis pour la suite ?
      </label>
      <textarea
        id="pokemon-suggestion"
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={1000}
        rows={4}
        placeholder="Idée, bug…"
        className="w-full resize-y rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary"
      />
      <button
        type="submit"
        disabled={sending || !text.trim()}
        className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
      >
        Envoyer
      </button>
      <p role="status" className="text-sm text-gray-600">{status}</p>
    </form>
  );
}

export default function PokemonUpdates() {
  return (
    <details className="group mx-auto w-full max-w-3xl rounded-2xl border border-gray-200/80 bg-white shadow-sm">
      <summary
        className="flex cursor-pointer list-none items-center gap-3 rounded-2xl p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden"
        onKeyDown={(event) => {
          // Entrée ouvre le panneau au lieu d'envoyer Start au jeu.
          if (event.key === "Enter") event.stopPropagation();
        }}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <History size={20} aria-hidden="true" />
        </span>
        <span className="grow text-sm font-semibold text-secondary">Nouveautés</span>
        <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">
          v{releases[0].version}
        </span>
        <ChevronDown size={18} className="shrink-0 text-gray-500 group-open:rotate-180" aria-hidden="true" />
      </summary>

      <div className="grid gap-5 border-t border-gray-100 p-4 sm:grid-cols-[3fr_2fr] sm:p-5">
        <ul className="divide-y divide-gray-100 self-start">
          {releases.map(({ version, title, description, icon: Icon }) => (
            <li key={version} className="flex gap-3 py-3 text-sm">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex justify-between gap-3">
                  <span className="font-semibold text-secondary">{title}</span>
                  <span className="text-gray-500">v{version}</span>
                </p>
                <p className="mt-0.5 leading-relaxed text-gray-600">{description}</p>
              </div>
            </li>
          ))}
        </ul>
        <SuggestionForm />
      </div>
    </details>
  );
}
