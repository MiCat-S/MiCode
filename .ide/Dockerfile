FROM node:26.15.1-bookworm AS node
FROM ghcr.io/realm/swiftlint:0.65.1
COPY --from=node /usr/local/ /usr/local/
ENTRYPOINT []
CMD ["/bin/bash"]

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl git jq openssh-client unzip zip xz-utils rsync sqlite3 \
    build-essential pkg-config python3 libsecret-1-dev xvfb xauth openjdk-17-jre-headless \
    libgtk-3-0t64 libxss1 libxtst6 libnotify4 \
    libcurl4-openssl-dev libexpat1-dev libpcre2-dev libssl-dev zlib1g-dev \
    && rm -rf /var/lib/apt/lists/*

# The Git integration tests need a newer Git than the distribution, and content search needs PCRE.
RUN curl -fsSL https://www.kernel.org/pub/software/scm/git/git-2.51.2.tar.xz -o /tmp/git.tar.xz \
    && tar -xJf /tmp/git.tar.xz -C /tmp \
    && make -C /tmp/git-2.51.2 -j4 prefix=/usr/local NO_GETTEXT=YesPlease NO_TCLTK=YesPlease USE_LIBPCRE=YesPlease install \
    && rm -rf /tmp/git-2.51.2 /tmp/git.tar.xz \
    && cd /tmp && echo aab > pcre.txt && git grep --no-index -qP "a+b" pcre.txt && rm pcre.txt

RUN curl -fsSL https://github.com/pinterest/ktlint/releases/download/2.0.0/ktlint -o /usr/local/bin/ktlint \
    && curl -fsSL https://github.com/detekt/detekt/releases/download/v1.23.8/detekt-cli-1.23.8-all.jar -o /opt/detekt.jar \
    && printf '%s\n' '#!/bin/sh' 'exec java -jar /opt/detekt.jar "$@"' > /usr/local/bin/detekt \
    && chmod +x /usr/local/bin/ktlint /usr/local/bin/detekt \
    && swiftlint version && ktlint --version && detekt --version

ENV PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright
# Names under three characters are not redacted from feedback, which a server test checks.
RUN useradd -m runner \
    && npm install -g pnpm@12.26.0 \
    && npx -y playwright@1.64.1 install --with-deps --only-shell chromium \
    && chown -R runner:runner /opt/ms-playwright \
    && rm -rf /var/lib/apt/lists/*
ENV PATH=/workspace/node_modules/.bin:$PATH
