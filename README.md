# Voice Retail Manager

**A Voice-First AI Assistant for Small Grocery Store Owners**

## About the Project

Voice Retail Manager is an AI-powered, voice-first retail management assistant designed for small grocery shop owners. It helps shopkeepers manage daily store activities using simple voice commands in regional Indian languages.

The goal is to make retail management easier, faster, and more accessible, especially for shop owners who may find traditional software difficult to use.

## Problem Statement

Small grocery shop owners often manage inventory, sales, billing, and product prices manually. During busy hours, maintaining written records takes time and can lead to mistakes.

Many existing digital solutions also require typing and English-language interaction, making them less convenient for some shop owners.

## Our Solution

Voice Retail Manager allows shop owners to interact with the application through voice commands. They can manage common store activities using their preferred supported language.

The application aims to make everyday retail operations simple through voice-first interaction.

## Key Features

- **Voice-Based Interaction:** Manage store activities using voice commands.
- **Inventory Management:** Add products and update stock quantities.
- **Stock Information:** View product and stock details.
- **Billing Support:** Add customer-purchased items to a billing list.
- **Sales Summary:** View sales-related information.
- **Price Management:** Update product prices.
- **Text-to-Speech:** Receive spoken responses from the application.
- **Multilingual Support:** Interact in supported Indian languages.

## Supported Languages

- Kannada
- Telugu
- Tamil
- Malayalam
- Hindi
- English

## Technology Stack

- React
- TypeScript
- Vite
- Node.js
- Express.js
- Google Gemini API
- Text-to-Speech (edge-tts-universal)
- Docker
- Docker Compose

## Getting Started

### Prerequisites

- Node.js
- npm
- Google Gemini API key

### Run Locally

1. Clone the repository:

   ```bash
   git clone https://github.com/Sha12-mL/build-for-bharat-voice-retail-manager-2026.git
   ```

2. Open the project folder:

   ```bash
   cd build-for-bharat-voice-retail-manager-2026
   ```

3. Install dependencies:

   ```bash
   npm install
   ```

4. Configure your Gemini API key in the environment file.

   Create a `.env` file using `.env.example` as a reference and add your API key:

   ```env
   GEMINI_API_KEY=your_gemini_api_key
   ```

5. Start the development server:

   ```bash
   npm run dev
   ```

6. Open the local application in your browser using the URL displayed in the terminal.

## Run Using Docker

Make sure Docker Desktop is installed and running.

Build and start the application:

```bash
docker compose up --build
```

Open:

```text
http://localhost:3000
```

To stop the application:

```bash
docker compose down
```

Configure a valid Gemini API key in the Docker environment before using AI-powered features.

## AI Studio

Original application developed using Google AI Studio:

https://ai.studio/apps/84c6d5c5-7c53-43f3-901f-e405b02c2fb8

## Hackathon

**India Voice-First AI Hackathon 2026**

## Vision

To make digital retail management accessible to every small shop owner through simple, natural, and multilingual voice interaction.












