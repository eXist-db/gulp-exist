/**
 * @typedef { import("@existdb/node-exist").NodeExistXmlRpcClient } NodeExistXmlRpcClient
 */

/**
 * @typedef { import("streamx").Transform } Transform
 */

// dependencies
import os from 'os'
import { Transform } from 'streamx'
import log from 'fancy-log'
import PluginError from 'plugin-error'
import assign from 'lodash.assign'
import Path from 'path'
import { loadEnvFile } from 'node:process'
import { getXmlRpcClient, getMimeType, defineMimeTypes, readOptionsFromEnv } from '@existdb/node-exist'

/**
 * @typedef {Object} GulpExistConnectionOptions
 * @prop {string} [host] database host, default: "localhost"
 * @prop {string} [port] database port, default: "8443"
 * @prop {"http:"|"https:"} [protocol] default: "https:"
 * @prop {boolean} [secure] use HTTPS? overrides "protocol" when set
 * @prop {string} [path] path to XMLRPC, default: "/exist/xmlrpc"
 * @prop {{user:string, pass:string}} [basic_auth] database user credentials, default: "guest/guest"
 * @prop {boolean} [rejectUnauthorized] enforce valid certificates, default: true for remote hosts
 * @prop {number} [timeout] milliseconds to wait for response headers and between body chunks, default: 0 (waits indefinitely)
 * @prop {number} [connections] at most this many requests run at the same time, default: 16
 */

/**
 * gulp-exist connects over HTTPS to port 8443 by default.
 *
 * To connect over HTTP set "secure" to false (or "protocol" to "http:")
 * and "port" to 8080 (the ports may differ in your installation).
 *
 * The default is set as "protocol" and not as "secure", because "secure"
 * overrides "protocol" in node-exist and readOptionsFromEnv returns "protocol".
 * @type {GulpExistConnectionOptions}
 */
const defaultRPCoptions = {
  host: 'localhost',
  port: '8443',
  protocol: 'https:',
  path: '/exist/xmlrpc',
  basic_auth: {
    user: 'guest',
    pass: 'guest'
  }
}

/**
 * @typedef {string} UnixPermission unix style permission string
 *
 */

/**
 * @typedef {Object} GulpExistUploadOptions
 * @prop {boolean} [html5AsBinary] override mimetype for invalid HTML, default: false
 * @prop {string} target collection to write to, default: ""
 * @prop {Object<string,UnixPermission>} [permissions] mapping of filename to unix style permission string
 */

/**
 * @type {GulpExistUploadOptions}
 */
const defaultUploadOptions = {
  html5AsBinary: false,
  target: '',
  permissions: null
}

/**
 * @typedef {Object} GulpExistQueryOptions
 * @prop {boolean} [printXqlResults] default: true
 * @prop {"xml"|"json"|string} xqlOutputExt the file extension the results are written to
 * @prop {Object} queryParams query parameters passed to eXist-db,
 *   "timeout" (milliseconds) overrides the connection timeout for this query and is not sent to eXist-db
 */

/**
 * @type {GulpExistQueryOptions}
 */
const defaultQueryOptions = {
  printXqlResults: true,
  xqlOutputExt: 'xml',
  queryParams: {}
}

const isWin = os.platform() === 'win32'

function isSaxParserError (error) {
  return error && error.faultString && /SAXParseException/.test(error.faultString)
}

function normalizePath (path) {
  return isWin ? Path.normalize(path).replace(/\\/g, '/') : Path.normalize(path)
}

function createCollection (client, collection) {
  const normalizedCollectionPath = normalizePath(collection)
  log('Creating collection "' + normalizedCollectionPath + '"...')
  return client.collections.create(normalizedCollectionPath)
}

/**
 * upload a file to the connected database
 * missing collections will be created
 *
 * @param {NodeExistXmlRpcClient} client
 * @param {GulpExistUploadOptions} options
 * @return {Transform} store files from stream
 */
function dest (client, options) {
  const conf = assign({}, defaultUploadOptions, options)

  return new Transform({
    transform (file, callback) {
      if (file.isStream()) {
        return this.emit('error', new PluginError('gulp-exist', 'Streaming not supported'))
      }

      if (file.isDirectory()) {
        return createCollection(client, normalizePath(conf.target + '/' + file.relative))
          .then(_ => callback())
          .catch(e => callback(e))
      }

      if (file.isNull()) {
        return callback()
      }

      const remotePath = normalizePath(conf.target + '/' + file.relative)

      const folder = file.relative.substring(0, file.relative.length - file.basename.length)
      const collection = Path.normalize(conf.target) + '/' + folder

      // create target collection if neccessary
      return client.collections.describe(collection)
        .then(null, function (e) {
          if (e.faultString) {
            log(`collection ${collection} not found`)
            return createCollection(client, collection)
          }
          // server may be down, unreachable or misconfigured
          return Promise.reject(e)
        })

      // then upload file
        .then(function (result) {
          log('Storing "' + file.base + file.relative + '" as (' + getMimeType(file.path) + ')...')
          return client.documents.upload(file.contents)
        })

      // parse file on server
        .then(function (result) {
          return client.documents.parseLocal(result, remotePath, { mimetype: getMimeType(file.path) })
        })

      // handle re-upload as octet stream if parsing failed and html5AsBinary is set
        .then(null, function (error) {
          if (isSaxParserError(error) && conf.html5AsBinary && file.extname === '.html') {
            log(file.relative + ' is not well-formed XML, storing as binary...')
            return client.documents.upload(file.contents)
              .then(function (result) {
                return client.documents.parseLocal(result, remotePath, { mimetype: 'application/octet-stream' })
              })
          } else {
            throw error
          }
        })

      // Then override permissions if specified in options
        .then(function (result) {
          if (conf.permissions && file.relative in conf.permissions) {
            log('Setting permissions for "' + normalizePath(file.relative) + '" (' + conf.permissions[file.relative] + ')...')
            return client.resources.setPermissions(remotePath, conf.permissions[file.relative])
          }
        })

      // Print result and proceed to next file
        .then(function (result) {
          log(' ✔ ︎' + remotePath + ' stored')
          return callback(null, file)
        })
        .catch(function (error) {
          let errorMessage
          if (isSaxParserError(error)) {
          // Failed to invoke method parseLocal in class org.exist.xmlrpc.RpcConnection: org.xml.sax.SAXException:
            errorMessage = error.faultString.split('\n')[0].substring(102)
          } else {
            errorMessage = error.message
          }
          log.error(' ✖ ' + remotePath + ' was not stored. Reason:', errorMessage)
          return callback(error)
        })
    }
  })
}

/**
 * upload and execute an xquery script
 * save the results to a file
 * appends the date of execution
 * and the expected file extension
 *
 * @param {NodeExistXmlRpcClient} client
 * @param {GulpExistQueryOptions} options
 * @return {Transform} upload and execute files from stream
 */
function query (client, options) {
  const conf = assign({}, defaultQueryOptions, options)

  return new Transform({
    transform (file, callback) {
      if (file.isStream()) {
        return callback(new PluginError('gulp-exist', 'Streaming not supported'))
      }

      if (file.isDirectory() || file.isNull()) {
        callback()
        return
      }

      log('Running XQuery on server: ' + file.relative)

      client.queries.readAll(file.contents, conf.queryParams)
        .then(function (result) {
          const resultBuffer = Buffer.concat(result.pages)
          if (conf.printXqlResults) {
            log(resultBuffer.toString())
          }

          file.extname = `.${new Date().toJSON()}.${conf.xqlOutputExt}`
          file.contents = resultBuffer

          return callback(null, file)
        })
        .catch(function (error) {
          return callback(new PluginError('gulp-exist', 'Error running XQuery ' + file.relative + ':\n' + error))
        })
    }
  })
}

/**
 * check if a file exists in the database and if the local file is newer
 *
 * @param {NodeExistXmlRpcClient} client
 * @param {GulpExistUploadOptions} options
 * @return {Transform} filter files from stream that are older
 */
function newer (client, options) {
  const conf = assign({}, defaultUploadOptions, options)

  return new Transform({
    transform (file, callback) {
      if (file.isDirectory()) {
        const collection = normalizePath(conf.target + '/' + file.relative)
        client.collections.describe(collection)
          .then(function () {
            callback(null)
          }, function () {
            callback(null, file)
          })

        return
      }

      client.resources.describe(normalizePath(conf.target + '/' + file.relative))
        .then(function (resourceInfo) {
          const newer = !Object.prototype.hasOwnProperty.call(resourceInfo, 'modified') || (Date.parse(file.stat.mtime) > Date.parse(resourceInfo.modified))
          callback(null, newer ? file : null)
        })
        .catch(function (e) {
          callback(e)
        })
    }
  })
}

/**
 * @typedef {Object} GulpExistInstallationOptions
 * @prop {string} [packageUri] deprecated
 * @prop {string} [customPackageRepoUrl]
 */

/**
 * Install a XAR package in the database
 *
 * @param {NodeExistXmlRpcClient} client database client
 * @param {GulpExistInstallationOptions} options installation options
 * @return {Transform} install XAR from vinyl file stream
 */
function install (client, options) {
  const customPackageRepoUrl = options && options.customPackageRepoUrl ? options.customPackageRepoUrl : null

  return new Transform({
    transform (file, callback) {
      const xarName = file.basename
      if (file.isStream()) { return callback(new PluginError('gulp-exist', 'Streaming not supported')) }
      if (file.isDirectory()) { return callback(new PluginError('gulp-exist', `Source "${xarName}" is a directory`)) }
      if (file.isNull()) { return callback(new PluginError('gulp-exist', `Source "${xarName}" is null`)) }
      if (file.extname !== '.xar') { return callback(new PluginError('gulp-exist', `Source "${xarName}" is not a XAR package`)) }

      log(`Uploading ${xarName} (${file.contents.length} bytes)`)

      client.app.upload(file.contents, xarName)
        .then(response => {
          if (!response.success) {
            return callback(new PluginError('gulp-exist', `XAR was not uploaded: ${response.error}`))
          }
          log(`Install ${xarName}`)
          return client.app.install(xarName, customPackageRepoUrl)
        })
        .then(response => {
          if (!response.success) {
            return callback(new PluginError('gulp-exist', `XAR Installation failed: ${response.error}`))
          }
          if (response.result.update) {
            log('Application was updated')
            return callback(null, response)
          }
          log('Application was installed')
          callback(null, response)
        })
        .catch(error => {
          callback(new PluginError('gulp-exist', `XAR Installation failed: ${error}`))
        })
    }
  })
}

/**
 * @typedef {Object} GulpExist
 * @prop {(options:GulpExistUploadOptions) => Transform} dest
 * @prop {(options:GulpExistQueryOptions) => Transform} query
 * @prop {(options:GulpExistUploadOptions) => Transform} newer
 * @prop {(options:GulpExistInstallationOptions) => Transform} install
 */

/**
 * create database client and bind methods to it
 *
 * @param {GulpExistConnectionOptions} options
 * @return {GulpExist} bound methods
 */
function createClient (options) {
  // TODO sanity checks
  const _options = assign({}, defaultRPCoptions, options)
  const client = getXmlRpcClient(_options)
  return {
    dest: dest.bind(null, client),
    query: query.bind(null, client),
    newer: newer.bind(null, client),
    install: install.bind(null, client)
  }
}

/**
 * create a database client with the connection read from the environment
 *
 * Variables are read from a file first, if it exists.
 * Variables that are already set in the environment are not overridden.
 * @see readOptionsFromEnv for the variables that are read
 *
 * @param {string} [envFile] path to the file to load, default: ".env"
 * @return {GulpExist} bound methods
 */
function createExistClient (envFile = '.env') {
  try {
    loadEnvFile(envFile)
  } catch (e) {
    // it is fine to have no file, anything else is a problem
    if (e.code !== 'ENOENT') { throw e }
  }
  return createClient(readOptionsFromEnv())
}

export {
  createClient,
  createExistClient,
  defineMimeTypes,
  getMimeType,
  readOptionsFromEnv
}
