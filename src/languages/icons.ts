// File-type icons. Only the icons imported here end up in the bundle.
// Artwork: Material Icon Theme (MIT).
import c from 'material-icon-theme/icons/c.svg';
import clojure from 'material-icon-theme/icons/clojure.svg';
import cmake from 'material-icon-theme/icons/cmake.svg';
import console from 'material-icon-theme/icons/console.svg';
import cpp from 'material-icon-theme/icons/cpp.svg';
import csharp from 'material-icon-theme/icons/csharp.svg';
import css from 'material-icon-theme/icons/css.svg';
import dart from 'material-icon-theme/icons/dart.svg';
import database from 'material-icon-theme/icons/database.svg';
import diff from 'material-icon-theme/icons/diff.svg';
import docker from 'material-icon-theme/icons/docker.svg';
import document from 'material-icon-theme/icons/document.svg';
import erlang from 'material-icon-theme/icons/erlang.svg';
import git from 'material-icon-theme/icons/git.svg';
import go from 'material-icon-theme/icons/go.svg';
import groovy from 'material-icon-theme/icons/groovy.svg';
import h from 'material-icon-theme/icons/h.svg';
import haskell from 'material-icon-theme/icons/haskell.svg';
import html from 'material-icon-theme/icons/html.svg';
import java from 'material-icon-theme/icons/java.svg';
import javascript from 'material-icon-theme/icons/javascript.svg';
import json from 'material-icon-theme/icons/json.svg';
import julia from 'material-icon-theme/icons/julia.svg';
import kotlin from 'material-icon-theme/icons/kotlin.svg';
import less from 'material-icon-theme/icons/less.svg';
import log from 'material-icon-theme/icons/log.svg';
import lua from 'material-icon-theme/icons/lua.svg';
import makefile from 'material-icon-theme/icons/makefile.svg';
import markdown from 'material-icon-theme/icons/markdown.svg';
import nginx from 'material-icon-theme/icons/nginx.svg';
import objectiveC from 'material-icon-theme/icons/objective-c.svg';
import perl from 'material-icon-theme/icons/perl.svg';
import php from 'material-icon-theme/icons/php.svg';
import powershell from 'material-icon-theme/icons/powershell.svg';
import proto from 'material-icon-theme/icons/proto.svg';
import python from 'material-icon-theme/icons/python.svg';
import r from 'material-icon-theme/icons/r.svg';
import react from 'material-icon-theme/icons/react.svg';
import reactTs from 'material-icon-theme/icons/react_ts.svg';
import ruby from 'material-icon-theme/icons/ruby.svg';
import rust from 'material-icon-theme/icons/rust.svg';
import sass from 'material-icon-theme/icons/sass.svg';
import scala from 'material-icon-theme/icons/scala.svg';
import settings from 'material-icon-theme/icons/settings.svg';
import svg from 'material-icon-theme/icons/svg.svg';
import swift from 'material-icon-theme/icons/swift.svg';
import table from 'material-icon-theme/icons/table.svg';
import tex from 'material-icon-theme/icons/tex.svg';
import toml from 'material-icon-theme/icons/toml.svg';
import tune from 'material-icon-theme/icons/tune.svg';
import typescript from 'material-icon-theme/icons/typescript.svg';
import vue from 'material-icon-theme/icons/vue.svg';
import xml from 'material-icon-theme/icons/xml.svg';
import yaml from 'material-icon-theme/icons/yaml.svg';

export const languageIcons: Record<string, string> = {
  c,
  clojure,
  cmake,
  console,
  cpp,
  csharp,
  css,
  dart,
  database,
  diff,
  docker,
  document,
  erlang,
  git,
  go,
  groovy,
  h,
  haskell,
  html,
  java,
  javascript,
  json,
  julia,
  kotlin,
  less,
  log,
  lua,
  makefile,
  markdown,
  nginx,
  objectiveC,
  perl,
  php,
  powershell,
  proto,
  python,
  r,
  react,
  reactTs,
  ruby,
  rust,
  sass,
  scala,
  settings,
  svg,
  swift,
  table,
  tex,
  toml,
  tune,
  typescript,
  vue,
  xml,
  yaml,
};

export function iconUrl(key: string): string {
  return languageIcons[key] ?? languageIcons.document;
}
