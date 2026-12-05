FROM python:3.12-slim
WORKDIR /opt/floodsafe
COPY floodsafe-earthquake-server/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt
COPY floodsafe-earthquake-server/ /opt/floodsafe/floodsafe-earthquake-server/
COPY floodsafe-nepal/v24/nepal-districts.geojson /opt/floodsafe/floodsafe-nepal/v24/nepal-districts.geojson
RUN mkdir -p /data && chown -R 10001:10001 /data /opt/floodsafe
USER 10001:10001
ENV FLOODSAFE_QUAKE_DB=/data/quake-state.sqlite3 PYTHONUNBUFFERED=1 FLOODSAFE_QUAKE_SEND=0 NEMRC_POLL_ENABLED=0
VOLUME ["/data"]
CMD ["python","/opt/floodsafe/floodsafe-earthquake-server/monitor.py"]
