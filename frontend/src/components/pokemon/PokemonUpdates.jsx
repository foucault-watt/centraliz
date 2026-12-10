import { useState } from "react";
import { ChevronDown, FastForward, Gamepad2, History, Medal, MessageCircle, Radio, Users, Zap } from "lucide-react";
import { fetchApi } from "../../utils/api";

const releases = [
  {
    version: "1.3",
    title: "Chat et fil d’activité",
    changes: [
      {
        icon: MessageCircle,
        title: "Discuter pendant la partie",
        description: "Un chat permet d’échanger avec les autres joueurs directement à côté du jeu, en messages de 300 caractères au plus. Sur grand écran, il s’affiche à gauche de la liste des joueurs.",
      },
      {
        icon: Medal,
        title: "Les moments forts de la partie",
        description: "Le fil d’activité mêle les messages et les événements du jeu, comme les badges obtenus ou les Pokémon capturés. Des filtres permettent de n’afficher que le chat ou que les événements, et un récapitulatif indique ce qui s’est passé depuis la dernière visite.",
      },
    ],
  },
  {
    version: "1.2",
    title: "Partie en vitesse ×2",
    changes: [
      {
        icon: FastForward,
        title: "Le jeu tourne deux fois plus vite",
        description: "La partie avance maintenant à vitesse ×2 pour tout le monde : déplacements, dialogues et combats vont deux fois plus vite.",
      },
    ],
  },
  {
    version: "1.1",
    title: "Image en direct",
    changes: [
      {
        icon: Radio,
        title: "Chaque image arrive dès qu’elle change",
        description: "Le serveur envoie maintenant chaque nouvelle image au moment où elle apparaît, au lieu d’attendre que le navigateur la demande. Plus d’images sautées pendant les déplacements, et moins de données consommées. Si la connexion ne le permet pas, la page repasse d’elle-même à l’ancien mode.",
      },
    ],
  },
  {
    version: "1.0",
    title: "Première version",
    changes: [
      {
        icon: Zap,
        title: "Jusqu’à 30 images par seconde",
        description: "L’affichage passe de 10 à 30 images par seconde au maximum pour rendre les déplacements plus fluides. Quand l’écran reste identique, l’image n’est pas renvoyée.",
      },
      {
        icon: Gamepad2,
        title: "Une manette sur mobile et sur PC",
        description: "La partie se joue avec la manette tactile ou les raccourcis clavier. Une direction maintenue fait avancer en continu.",
      },
      {
        icon: Users,
        title: "Qui joue, qui regarde ?",
        description: "La liste sous la console indique qui regarde la partie et qui a récemment utilisé les commandes, sur téléphone ou sur ordinateur.",
      },
    ],
  },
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

function UpdateList({ items }) {
  return (
    <ul className="divide-y divide-gray-100">
      {items.map(({ icon: Icon, title, description }) => (
        <li key={title} className="flex gap-3 py-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon size={16} aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-secondary">{title}</p>
            <p className="mt-0.5 text-sm leading-relaxed text-gray-600">{description}</p>
          </div>
        </li>
      ))}
    </ul>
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
        <div className="space-y-5">
          {releases.map(({ version, title, changes }) => (
            <section key={version}>
              <h2 className="font-semibold text-secondary">{title} <span className="text-sm font-medium text-gray-500">· v{version}</span></h2>
              <UpdateList items={changes} />
            </section>
          ))}
        </div>
        <SuggestionForm />
      </div>
    </details>
  );
}
