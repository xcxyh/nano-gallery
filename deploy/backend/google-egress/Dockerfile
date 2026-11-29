FROM public.ecr.aws/docker/library/debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e

# Provide the signed, pinned Cloudflare package described in the backend runbook.
COPY warp.deb /tmp/warp.deb
RUN sed -i 's#deb.debian.org#mirrors.cloud.aliyuncs.com#g' /etc/apt/sources.list.d/debian.sources && \
    apt-get -o Acquire::Retries=1 -o Acquire::http::Timeout=15 update -qq && \
    apt-get -o Acquire::Retries=1 -o Acquire::http::Timeout=15 install -y -qq --no-install-recommends ca-certificates curl /tmp/warp.deb && \
    warp-cli --version && apt-get clean
RUN apt-get -o Acquire::Retries=1 -o Acquire::http::Timeout=15 install -y -qq --no-install-recommends socat && apt-get clean
COPY --chmod=0755 start.sh /usr/local/bin/start-google-egress
ENTRYPOINT ["/usr/local/bin/start-google-egress"]
