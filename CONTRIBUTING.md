# Contribuindo

## Fluxo

1. Todo o trabalho entra na branch `main` por pull request.
2. Antes de abrir PR ou fazer push, rode:
   ```bash
   npm run typecheck && npm test && npm run build
   ```
3. Mantenha mudanças pequenas e com testes (`*.test.ts` ao lado do código).
4. Faça o merge do PR com **merge commit**, sem squash: o semantic-release lê o tipo de cada commit.

## Commits

**Gitmoji + Conventional Commits**: `<gitmoji> tipo(escopo): descrição curta`. O gitmoji define a versão publicada: 💥 major, ✨ minor, 🐛 🚑️ 🔒️ patch, demais sem release. Assunto com no máximo 100 caracteres.

## Release

A cada push em `main`, o workflow [ci](.github/workflows/ci.yml) valida e roda o semantic-release, que gera o `.p365`, assina, publica no GitHub Packages e cria o GitHub Release. Branches `rc-<nome>` publicam pré-releases.

O release exige os secrets `PLUGIN_SIGNING_KEY` (chave privada Ed25519 em PEM) e `RELEASE_TOKEN`:

```sh
npx plantao-plugin keygen --out ~/.plantao365-publisher
gh secret set PLUGIN_SIGNING_KEY --repo plantao365/aws-ses-plugin < ~/.plantao365-publisher/plugin-signing.pem
```

Nunca commite `.env`, chaves (`.pem`) ou pacotes gerados.

## Quebra de compatibilidade

Commit `💥` gera versão major. Depois do release, o job `announce-breaking` do CI publica as notas como comentário na discussão fixada **Como receber alertas de quebra de compatibilidade e datas de versões** (Discussions › Announcements); não renomeie o título. Data prevista e guia de migração entram à mão, antes da release.
