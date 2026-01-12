# OnboardIT

IT-Onboarding Checklisten-Tool für Teams.

## 🚀 Schnellstart

### Lokal entwickeln

```bash
# Dependencies installieren
npm install

# Entwicklungsserver starten
npm run dev
```

### Auf Vercel deployen

1. Dieses Repo auf GitHub hochladen
2. [vercel.com](https://vercel.com) öffnen → Mit GitHub einloggen
3. "Add New Project" → Dieses Repo auswählen
4. Environment Variables hinzufügen:
   - `VITE_SUPABASE_URL` = deine Supabase URL
   - `VITE_SUPABASE_ANON_KEY` = dein Supabase Anon Key
5. Deploy klicken

## ⚙️ Konfiguration

Die Supabase-Keys sind bereits in `.env` eingetragen. Bei Vercel musst du sie als Environment Variables hinzufügen.

## 📦 Tech Stack

- React 18
- Vite
- Supabase (Auth + Database)

## 🔒 Features

- Multi-Tenant (jede Firma sieht nur ihre Daten)
- Rollen: Owner, Admin, Member
- Echtzeit-Updates
- Mobile-optimiert
