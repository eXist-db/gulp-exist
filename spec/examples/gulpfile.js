/**
 * an example gulpfile to make ant-less existdb package builds a reality
 */
import { src, dest, watch, series, parallel, lastRun } from 'gulp'

import del from 'delete'
import zip from 'gulp-zip'
import rename from 'gulp-rename'

import sass from 'gulp-sass'
import uglify from 'gulp-uglify-es'

import { readFileSync } from 'fs'

import { createExistClient } from '@existdb/gulp-exist'
import replace from '@existdb/gulp-replace-tmpl'

// read version and license from package.json
const { version, license } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
// read additional package metadata from .existdb.json
const packageMetadata = JSON.parse(readFileSync(new URL('./.existdb.json', import.meta.url), 'utf8')).package

// the sources of the application are read from here
const sourceDir = 'app'
// the application is assembled here, this folder is emptied before each build
const buildDir = 'build'
// the package for distribution (XAR) is written to this folder
const distDir = 'dist'

// options to read files from sourceDir, the patterns are relative to it
const fromSource = { cwd: sourceDir, base: sourceDir }
// options to read everything that was built, binary files must not be re-encoded
const fromBuild = { cwd: buildDir, base: buildDir, encoding: false }

// .tmpl replacements, the first definition of a key wins
const replacements = [packageMetadata, { version, license }]

// the collection the application is deployed to
const target = `/db/apps/${packageMetadata.target}`

// the connection is read from the environment and from the file .env, if there is one:
// EXISTDB_SERVER, EXISTDB_USER, EXISTDB_PASS, EXISTDB_TIMEOUT, EXISTDB_CONNECTIONS
const existClient = createExistClient()

/**
 * empty the build folder
 * Use the `delete` module directly, instead of using gulp-rimraf
 */
export function clean (cb) {
  del([buildDir], cb)
}

const templateGlob = '*.tmpl'

/**
 * replace placeholders like @package.title@
 * in the .tmpl files in sourceDir (repo.xml.tmpl, expath-pkg.xml.tmpl) and
 * output to buildDir without the extension .tmpl
 */
export function templates () {
  return src(templateGlob, fromSource)
    .pipe(replace(replacements))
    .pipe(rename(path => { path.extname = '' }))
    .pipe(dest(buildDir))
}

function watchTemplates () {
  watch(templateGlob, { cwd: sourceDir }, series(templates))
}

const stylesGlob = 'scss/**/*.scss'

/**
 * compile SCSS styles and put them into the folder css in buildDir
 */
export function styles () {
  // without base the paths are relative to the folder scss
  return src(stylesGlob, { cwd: sourceDir })
    .pipe(sass().on('error', sass.logError))
    .pipe(dest(`${buildDir}/css`))
}

function watchStyles () {
  watch(stylesGlob, { cwd: sourceDir }, series(styles))
}

const scriptsGlob = 'js/**/*.js'

/**
 * minify EcmaSript files and put them into the folder js in buildDir
 */
function minifyEs () {
  return src(scriptsGlob, fromSource)
    .pipe(uglify())
    .pipe(dest(buildDir))
}

function watchEs () {
  watch(scriptsGlob, { cwd: sourceDir }, series(minifyEs))
}

const staticGlob = '**/*.{xml,html,xq,xquery,xql,xqm,xsl,xconf}'

/**
 * copy html templates, XSL stylesheet, XMLs and XQueries to buildDir
 */
function copyStatic () {
  return src(staticGlob, fromSource).pipe(dest(buildDir))
}

function watchStatic () {
  watch(staticGlob, { cwd: sourceDir }, series(copyStatic))
}

/**
 * Upload all files in the build folder to existdb.
 * This function will only upload what was changed
 * since the last run (see gulp documentation for lastRun).
 */
function deploy () {
  return src('**/*', { ...fromBuild, since: lastRun(deploy) })
    .pipe(existClient.dest({ target }))
}

function watchBuild () {
  watch('**/*', { cwd: buildDir }, series(deploy))
}

// construct the current xar name from available data
const packageName = () => `${packageMetadata.target}-${version}.xar`

/**
 * create the XAR package from the build folder in distDir
 */
function xar () {
  return src('**/*', fromBuild)
    .pipe(zip(packageName()))
    .pipe(dest(distDir))
}

/**
 * upload and install the latest built XAR
 */
function installXar () {
  return src(packageName(), { cwd: distDir, encoding: false })
    .pipe(existClient.install())
}

// composed tasks
const build = series(
  clean,
  styles,
  minifyEs,
  templates,
  copyStatic
)
const watchAll = parallel(
  watchStyles,
  watchEs,
  watchStatic,
  watchTemplates,
  watchBuild
)

const deployBuild = series(build, deploy)
const buildXar = series(build, xar)
const install = series(build, xar, installXar)

export {
  build,
  minifyEs as minify,
  copyStatic as copy,
  watchAll as watch,
  watchTemplates as 'watch:tmpl',
  watchStyles as 'watch:styles',
  watchEs as 'watch:es',
  watchStatic as 'watch:static',
  deployBuild as deploy,
  buildXar as xar,
  install
}

// main task for day to day development
export default series(build, deploy, watchAll)
