#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js n'est pas installé. Installe la version LTS depuis https://nodejs.org puis relance ce fichier."
  open https://nodejs.org
  read -p "Appuie sur Entrée pour fermer."
  exit 1
fi
[ -d node_modules ] || { echo "Première utilisation : installation en cours..."; npm install; }
echo "Salon Ciné démarre. NE FERME PAS cette fenêtre pendant que vous regardez."
(sleep 2; open http://localhost:3000) &
node server.js
