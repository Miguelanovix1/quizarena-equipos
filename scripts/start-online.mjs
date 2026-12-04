import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PORT = process.env.PORT || '3000';
const rootDir = process.cwd();
const distServer = path.join(rootDir, 'dist-server', 'index.js');
const cloudflaredPath = path.join(rootDir, 'tools', 'cloudflared.exe');

if (!fs.existsSync(distServer)) {
  console.error('❌ Falta compilar el proyecto. Ejecuta primero: npm run build');
  process.exit(1);
}

console.log('======================================================');
console.log('  🌐 Iniciando QuizArena en MODO ONLINE (HTTPS)');
console.log('  Funciona con iOS, Android y datos móviles 4G/5G');
console.log('======================================================\n');

const serverProc = spawn(process.execPath, [distServer], {
  stdio: 'inherit',
  env: { ...process.env, PORT },
});

let publicUrlReported = false;
let tunnelProc = null;

async function reportUrlToServer(url) {
  for (let i = 0; i < 20; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/api/internal/public-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      if (res.ok) return;
    } catch {
      // wait for server boot
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}

function announceUrl(url) {
  if (publicUrlReported) return;
  publicUrlReported = true;
  console.log('\n======================================================');
  console.log('✅ ¡LISTO! URL ONLINE PARA TODOS (iOS / Android / 4G):');
  console.log(`   👉 ${url}`);
  console.log('======================================================');
  console.log('Abre http://localhost:3000 (o esa misma URL) y pulsa "Códigos / QR".');
  console.log('Los QR ya apuntarán automáticamente a este enlace HTTPS.\n');
  reportUrlToServer(url);
}

function startSshFallback() {
  console.log('🔌 Abriendo túnel HTTPS alternativo (localhost.run)...');
  const ssh = spawn(
    'ssh',
    [
      '-T',
      '-o',
      'BatchMode=yes',
      '-o',
      'StrictHostKeyChecking=no',
      '-o',
      'ServerAliveInterval=30',
      '-R',
      `80:localhost:${PORT}`,
      'nokey@localhost.run',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const handleChunk = (chunk) => {
    const text = chunk.toString();
    const match = text.match(/https:\/\/[a-zA-Z0-9.-]+\.lhr\.life/);
    if (match) announceUrl(match[0]);
  };

  ssh.stdout.on('data', handleChunk);
  ssh.stderr.on('data', handleChunk);

  ssh.on('exit', (code) => {
    if (code !== 0) {
      console.log('\n⚠️ El túnel se desconectó. Reintentando en 3 segundos...');
      publicUrlReported = false;
      setTimeout(() => {
        tunnelProc = startTunnel();
      }, 3000);
    }
  });

  return ssh;
}

function startTunnel() {
  if (fs.existsSync(cloudflaredPath)) {
    console.log('🔌 Abriendo túnel HTTPS rápido con Cloudflare (espera 3-5 segundos)...');
    const cf = spawn(
      cloudflaredPath,
      ['tunnel', '--url', `http://127.0.0.1:${PORT}`, '--no-autoupdate'],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );

    const handleChunk = (chunk) => {
      const text = chunk.toString();
      const match = text.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/);
      if (match) announceUrl(match[0]);
    };

    cf.stdout.on('data', handleChunk);
    cf.stderr.on('data', handleChunk);

    cf.on('exit', (code) => {
      if (!publicUrlReported) {
        console.log('⚠️ Cloudflare Tunnel no pudo iniciar, probando túnel alternativo...');
        tunnelProc = startSshFallback();
      } else if (code !== 0) {
        console.log('\n⚠️ El túnel de Cloudflare se desconectó. Reintentando en 3 segundos...');
        publicUrlReported = false;
        setTimeout(() => {
          tunnelProc = startTunnel();
        }, 3000);
      }
    });

    return cf;
  }

  return startSshFallback();
}

setTimeout(() => {
  tunnelProc = startTunnel();
}, 1200);

function shutdown() {
  try {
    tunnelProc?.kill();
  } catch {}
  try {
    serverProc.kill();
  } catch {}
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
serverProc.on('exit', () => shutdown());
