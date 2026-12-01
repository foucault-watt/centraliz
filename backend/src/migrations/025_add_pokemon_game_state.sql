-- Dernier état connu de la partie Pokémon (badges, Pokédex, équipe), lu dans
-- la RAM de l'émulateur. Sert à publier, après un redémarrage du backend, les
-- événements survenus pendant la coupure. Une seule ligne (id = 1).
CREATE TABLE public.pokemon_game_state (
  id smallint NOT NULL DEFAULT 1 CHECK (id = 1),
  state jsonb NOT NULL,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT pokemon_game_state_pkey PRIMARY KEY (id)
);

-- Accès uniquement via le backend (clé service) : aucune politique publique.
ALTER TABLE public.pokemon_game_state ENABLE ROW LEVEL SECURITY;
