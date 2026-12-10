# Image de sauvegarde PostgreSQL (issue #9, NFR-03, NFR-04, NFR-07).
# curl : copie hors de l'hôte vers Cloud Storage par l'API JSON (issue #42, ADR-0027), sans le SDK gcloud
# (plusieurs centaines de Mo et un Python embarqué de plus à scanner).
# Même version majeure que le serveur : pg_dump doit être >= à la version du serveur.
FROM postgres:16-bookworm

# « upgrade » applique les correctifs de sécurité Debian publiés depuis la construction de l'image de base
# (le scan Trivy bloque les failles HIGH qui ont un correctif, issue #177).
RUN apt-get update \
  && apt-get upgrade -y --no-install-recommends \
  && apt-get install -y --no-install-recommends age ca-certificates curl \
  && rm -rf /var/lib/apt/lists/*

COPY --chmod=0755 backup.sh offsite.sh restore.sh loop.sh healthcheck.sh /usr/local/bin/

# Le volume de sauvegarde hérite de ce propriétaire à sa création.
RUN mkdir -p /backups && chown postgres:postgres /backups

# gosu (inclus dans l'image PostgreSQL) ne sert qu'à son entrypoint d'origine, remplacé ci-dessous. Compilé
# avec une version de Go ancienne, il fait échouer le scan Trivy : on le retire plutôt que de l'ignorer.
RUN rm -f /usr/local/bin/gosu

USER postgres

HEALTHCHECK --interval=5m --timeout=10s --start-period=10m \
  CMD ["/usr/local/bin/healthcheck.sh"]

ENTRYPOINT ["/usr/local/bin/loop.sh"]
