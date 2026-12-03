#!/bin/sh
# Önaláírt tanúsítvány a HTTPS-hez (vizsga / labor környezetbe).
# Éles használatra hitelesített tanúsítvány kell (pl. Let's Encrypt).
set -e
DIR="$(cd "$(dirname "$0")" && pwd)/certs"
mkdir -p "$DIR"
openssl req -x509 -nodes -newkey rsa:2048 -days 825 \
  -keyout "$DIR/loginet.key" -out "$DIR/loginet.crt" \
  -subj "/C=HU/L=Budapest/O=LogiNet/CN=www.loginet.example" \
  -addext "subjectAltName=DNS:www.loginet.example,IP:10.10.0.210"
chmod 600 "$DIR/loginet.key"
echo "Kész: $DIR/loginet.crt és $DIR/loginet.key"
