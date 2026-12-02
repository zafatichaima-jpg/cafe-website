<?php
/*
 * Maison ÉLORA - backend PHP (XAMPP / Apache)
 * Chaque client a son propre fichier dans le dossier data/ (ex: data/mohamed_gmail_com.json)
 * avec ses informations et ses réservations. Le mot de passe est stocké haché.
 */
date_default_timezone_set('Africa/Casablanca');
ini_set('display_errors', '0');   // un avertissement PHP ne doit jamais casser la réponse JSON
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

// ---------- Réglages (modifiables) ----------
const TABLES = [            // [numéro, nombre de places]
    [1, 2], [2, 2], [3, 2],
    [4, 4], [5, 4], [6, 4], [7, 4],
    [8, 6], [9, 6],
    [10, 8],
];
const SLOTS = ['08:00', '09:30', '11:00', '12:30', '14:00',
               '15:30', '17:00', '18:30', '20:00', '21:30'];   // chaque créneau dure 1h30
const DAYS_AHEAD = 30;      // réservation possible jusqu'à 30 jours à l'avance
const MAX_GUESTS = 8;       // = plus grande table
const MAX_FAILS = 5;        // tentatives de connexion ratées avant blocage de 10 minutes

define('DATA_DIR', __DIR__ . '/data');
if (!is_dir(DATA_DIR)) { @mkdir(DATA_DIR, 0775, true); }

// Protège le dossier data/ (Apache) : personne ne peut ouvrir les fichiers depuis le navigateur
if (!file_exists(DATA_DIR . '/.htaccess')) {
    @file_put_contents(DATA_DIR . '/.htaccess', "Require all denied\n");
}

session_set_cookie_params(['lifetime' => 7 * 86400, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
session_start();

// ---------- Utilitaires ----------
function out($data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}
function fail(string $msg, int $code = 400): void { out(['error' => $msg], $code); }

function body(): array {
    $raw = file_get_contents('php://input', false, null, 0, 10001);
    if ($raw === false || $raw === '' || strlen($raw) > 10000) { return []; }
    $d = json_decode($raw, true);
    return is_array($d) ? $d : [];
}
function clean($s, int $n): string {
    return mb_substr(trim((string)($s ?? '')), 0, $n);
}
function with_lock(callable $fn) {      // un seul à la fois : pas de double réservation
    $h = fopen(DATA_DIR . '/.lock', 'c');
    flock($h, LOCK_EX);
    try { return $fn(); }
    finally { flock($h, LOCK_UN); fclose($h); }
}

// ---------- Stockage : un fichier JSON par utilisateur ----------
function slugify(string $email): string {
    $s = trim(preg_replace('/[^a-z0-9]+/', '_', strtolower($email)), '_');
    return substr($s, 0, 60) ?: 'client';
}
function user_path(string $fname): string { return DATA_DIR . '/' . $fname; }
function read_user(string $fname): ?array {
    if (!preg_match('/^[a-z0-9_]+\.json$/', $fname) || !is_file(user_path($fname))) { return null; }
    $d = json_decode((string)file_get_contents(user_path($fname)), true);
    return is_array($d) ? $d : null;
}
function write_user(string $fname, array $data): void {
    $tmp = user_path($fname) . '.tmp';
    file_put_contents($tmp, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    rename($tmp, user_path($fname));
}
function all_users(): array {
    $list = [];
    foreach (glob(DATA_DIR . '/*.json') ?: [] as $path) {
        $f = basename($path);
        $u = read_user($f);
        if ($u) { $list[$f] = $u; }
    }
    return $list;
}
function find_by_email(string $email): array {
    foreach (all_users() as $f => $u) {
        if (($u['email'] ?? '') === $email) { return [$f, $u]; }
    }
    return [null, null];
}
function public_user(array $u): array {
    return ['name' => $u['name'], 'email' => $u['email'], 'phone' => $u['phone'],
            'created' => $u['created'], 'reservations' => array_values($u['reservations'] ?? [])];
}
function current_user(): array {
    $f = $_SESSION['file'] ?? null;
    $u = $f ? read_user($f) : null;
    return $u ? [$f, $u] : [null, null];
}

// ---------- Disponibilités ----------
/** index[date][heure] = [numéros de tables prises] (lu une seule fois, tous clients confondus) */
function booking_index(): array {
    $idx = [];
    foreach (all_users() as $u) {
        foreach ($u['reservations'] ?? [] as $r) {
            if (($r['status'] ?? '') === 'confirmée') { $idx[$r['date']][$r['time']][] = $r['table']; }
        }
    }
    return $idx;
}
function free_tables(array $idx, string $day, string $slot, int $guests): array {
    $taken = $idx[$day][$slot] ?? [];
    $free = [];
    foreach (TABLES as [$n, $c]) {
        if (!in_array($n, $taken, true) && $c >= $guests) { $free[] = [$n, $c]; }
    }
    return $free;
}
function slot_is_past(string $day, string $slot): bool { return strtotime("$day $slot") < time(); }
function valid_day($day): bool {
    if (!is_string($day) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $day)) { return false; }
    $d = DateTime::createFromFormat('!Y-m-d', $day);
    if (!$d || $d->format('Y-m-d') !== $day) { return false; }
    return $day >= date('Y-m-d') && $day <= date('Y-m-d', strtotime('+' . DAYS_AHEAD . ' days'));
}

// ---------- Validation ----------
function valid_email(string $e): bool { return (bool)preg_match('/^[^@\s]+@[^@\s]+\.[^@\s]+$/', $e); }
function valid_phone(string $p): bool { return (bool)preg_match('/^[+\d][\d\s().-]{7,19}$/', $p); }

// ---------- Anti force-brute (connexion) ----------
function attempts_file(): string { return DATA_DIR . '/_login_attempts.dat'; }
function attempts_read(): array {
    $d = is_file(attempts_file()) ? json_decode((string)file_get_contents(attempts_file()), true) : [];
    return is_array($d) ? $d : [];
}
function attempts_write(array $a): void { file_put_contents(attempts_file(), json_encode($a)); }

// ---------- Routes ----------
$route  = $_GET['r'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];
$post   = ['register', 'login', 'logout', 'profile', 'reservations', 'reservations_cancel'];
if (in_array($route, $post, true) && $method !== 'POST') { fail('Méthode non autorisée.', 405); }

switch ($route) {

case 'config':
    out(['tables' => TABLES, 'slots' => SLOTS, 'daysAhead' => DAYS_AHEAD, 'maxGuests' => MAX_GUESTS]);

case 'availability':
    $g = $_GET['guests'] ?? '1';
    $guests = (is_string($g) && ctype_digit($g)) ? max(1, min(MAX_GUESTS, (int)$g)) : 1;
    $idx = booking_index();
    $day = $_GET['date'] ?? '';
    if ($day !== '') {                         // détail des créneaux d'un jour
        if (!valid_day($day)) { fail('Date invalide.'); }
        $slots = [];
        foreach (SLOTS as $s) {
            $free = slot_is_past($day, $s) ? [] : free_tables($idx, $day, $s, $guests);
            $slots[] = ['time' => $s, 'free' => count($free)];
        }
        out(['date' => $day, 'slots' => $slots]);
    }
    $days = [];                                // résumé des prochains jours
    for ($i = 0; $i <= DAYS_AHEAD; $i++) {
        $d = date('Y-m-d', strtotime("+$i days"));
        $n = 0;
        foreach (SLOTS as $s) {
            if (!slot_is_past($d, $s) && free_tables($idx, $d, $s, $guests)) { $n++; }
        }
        $days[] = ['date' => $d, 'freeSlots' => $n];
    }
    out(['days' => $days]);

case 'me':
    [, $u] = current_user();
    if (!$u) { fail('Non connecté.', 401); }
    out(public_user($u));

case 'register':
    $b = body();
    $name = clean($b['name'] ?? '', 60);
    $email = strtolower(clean($b['email'] ?? '', 120));
    $phone = clean($b['phone'] ?? '', 20);
    $password = (string)($b['password'] ?? '');
    if (mb_strlen($name) < 2)        { fail('Veuillez saisir votre nom.'); }
    if (!valid_email($email))        { fail('Email invalide.'); }
    if (!valid_phone($phone))        { fail('Numéro de téléphone invalide.'); }
    if (strlen($password) < 6 || strlen($password) > 100) { fail('Mot de passe : 6 caractères minimum.'); }
    $res = with_lock(function () use ($name, $email, $phone, $password) {
        [$f] = find_by_email($email);
        if ($f) { return [null, null]; }
        $base = slugify($email);
        $i = 1;
        do { $fname = $base . ($i === 1 ? '' : "_$i") . '.json'; $i++; } while (file_exists(user_path($fname)));
        $user = ['name' => $name, 'email' => $email, 'phone' => $phone,
                 'password_hash' => password_hash($password, PASSWORD_DEFAULT),
                 'created' => date('Y-m-d H:i'), 'reservations' => []];
        write_user($fname, $user);
        return [$fname, $user];
    });
    if (!$res[0]) { fail('Un compte existe déjà avec cet email.', 409); }
    session_regenerate_id(true);
    $_SESSION['file'] = $res[0];
    out(['user' => public_user($res[1])], 201);

case 'login':
    $b = body();
    $email = strtolower(clean($b['email'] ?? '', 120));
    $password = (string)($b['password'] ?? '');
    $att = attempts_read();
    [$n, $start] = $att[$email] ?? [0, 0];
    if ($n >= MAX_FAILS && time() - $start < 600) { fail('Trop de tentatives. Réessayez dans 10 minutes.', 429); }
    [$f, $u] = find_by_email($email);
    if (!$u || !password_verify($password, $u['password_hash'])) {
        $att[$email] = [($n && time() - $start < 600) ? $n + 1 : 1, ($n && time() - $start < 600) ? $start : time()];
        attempts_write($att);
        fail('Email ou mot de passe incorrect.', 401);
    }
    unset($att[$email]);
    attempts_write($att);
    session_regenerate_id(true);
    $_SESSION['file'] = $f;
    out(['user' => public_user($u)]);

case 'logout':
    $_SESSION = [];
    session_destroy();
    out(['ok' => true]);

case 'profile':
    [$f, $u] = current_user();
    if (!$u) { fail('Non connecté.', 401); }
    $b = body();
    $name = clean($b['name'] ?? '', 60);
    $phone = clean($b['phone'] ?? '', 20);
    if (mb_strlen($name) < 2 || !valid_phone($phone)) { fail('Nom ou téléphone invalide.'); }
    $u = with_lock(function () use ($f, $name, $phone) {
        $u = read_user($f);
        $u['name'] = $name; $u['phone'] = $phone;
        write_user($f, $u);
        return $u;
    });
    out(public_user($u));

case 'reservations':
    [$f, $u] = current_user();
    if (!$u) { fail('Connectez-vous pour réserver.', 401); }
    $b = body();
    $day = clean($b['date'] ?? '', 10);
    $slot = clean($b['time'] ?? '', 5);
    $guests = filter_var($b['guests'] ?? null, FILTER_VALIDATE_INT);
    $note = clean($b['note'] ?? '', 200);
    if (!valid_day($day) || !in_array($slot, SLOTS, true) || slot_is_past($day, $slot)) {
        fail('Date ou horaire non valide.');
    }
    if ($guests === false || $guests < 1 || $guests > MAX_GUESTS) {
        fail('Entre 1 et ' . MAX_GUESTS . ' personnes.');
    }
    $result = with_lock(function () use ($f, $day, $slot, $guests, $note) {
        $u = read_user($f);
        foreach ($u['reservations'] as $r) {
            if ($r['date'] === $day && $r['time'] === $slot && $r['status'] === 'confirmée') {
                return ['error' => 'Vous avez déjà une réservation à cet horaire.', 'code' => 409];
            }
        }
        $options = free_tables(booking_index(), $day, $slot, $guests);
        if (!$options) { return ['error' => 'Plus de table disponible pour ce créneau.', 'code' => 409]; }
        usort($options, fn($a, $b) => [$a[1], $a[0]] <=> [$b[1], $b[0]]);   // la plus petite table qui convient
        [$table, $seats] = $options[0];
        $res = ['id' => 'R' . strtoupper(bin2hex(random_bytes(3))), 'date' => $day, 'time' => $slot,
                'guests' => $guests, 'table' => $table, 'seats' => $seats, 'note' => $note,
                'status' => 'confirmée', 'created' => date('Y-m-d H:i')];
        $u['reservations'][] = $res;
        write_user($f, $u);
        return ['reservation' => $res, 'user' => public_user($u)];
    });
    if (isset($result['error'])) { fail($result['error'], $result['code']); }
    out($result, 201);

case 'reservations_cancel':
    [$f, $u] = current_user();
    if (!$u) { fail('Non connecté.', 401); }
    $id = clean(body()['id'] ?? '', 10);
    $u = with_lock(function () use ($f, $id) {
        $u = read_user($f);
        foreach ($u['reservations'] as &$r) {
            if ($r['id'] === $id && $r['status'] === 'confirmée') {
                $r['status'] = 'annulée';
                unset($r);
                write_user($f, $u);
                return $u;
            }
        }
        return null;
    });
    if (!$u) { fail('Réservation introuvable.', 404); }
    out(public_user($u));

default:
    fail('Introuvable.', 404);
}
