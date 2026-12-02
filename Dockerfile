FROM python:3.13-slim
RUN pip install --no-cache-dir mutagen==1.47.0 pillow==11.1.0
WORKDIR /srv
COPY app/ app/
COPY web/ web/
ENV PYTHONUNBUFFERED=1 TZ=Europe/Berlin PORT=8090 \
    ND_DB=/navidrome/navidrome.db WEB_DIR=/srv/web
EXPOSE 8090
USER 1000:1000
CMD ["python", "app/server.py"]
