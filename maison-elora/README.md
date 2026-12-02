# Maison ÉLORA – Coffeeshop & More

Static website: HTML5 + CSS3 + vanilla JavaScript (no build step).

```
maison-elora/
├── index.html
├── style.css
├── script.js
└── images/
    ├── logo.png           (your logo)
    ├── storefront.jpg     (your storefront photo)
    └── products/          (8 product photos, see images/README.txt)
```

Open `index.html` in a browser. Cart data persists in localStorage.

Placeholders to edit: address, phone, email, social links (Contact section in index.html);
prices/descriptions (PRODUCTS array in script.js); delivery fee (DELIVERY_FEE / FREE_DELIVERY_FROM).

---

## Réservation de table + espace client (XAMPP)

Installation :
1. Copier le dossier `maison-elora` dans `C:\xampp\htdocs\`
2. Dans XAMPP Control Panel : démarrer **Apache** (MySQL n'est pas nécessaire)
3. Ouvrir **http://localhost/maison-elora/** (ne pas ouvrir index.html par double-clic : la réservation a besoin d'Apache/PHP)

Fonctionnement :
- **Réservation** : nombre de personnes → date (dates complètes grisées) → horaire (tables libres affichées). Table attribuée automatiquement (la plus petite qui convient). Pas de double réservation.
- **Espace client** (icône 👤) : inscription / connexion email + mot de passe, modification des infos, tableau des réservations, annulation.
- **Données** : dossier `data/`, **un fichier JSON par client** (ex. `data/mohamed_gmail_com.json`). Mot de passe haché (jamais en clair).
- **Sécurité** : `data/.htaccess` interdit l'accès au dossier depuis le navigateur. Vérification : http://localhost/maison-elora/data/ doit afficher « Forbidden » (403).
- Réglages (tables, horaires, nombre de jours) : début de `api.php` (`TABLES`, `SLOTS`, `DAYS_AHEAD`).
- Nécessite PHP 7.4+ (XAMPP récent).
