# gulp-exist

[![version](https://img.shields.io/npm/v/@existdb/gulp-exist.svg)](https://www.npmjs.com/package/@existdb/gulp-exist)
![semantic release status](https://github.com/exist-db/gulp-exist/actions/workflows/semantic-release.yml/badge.svg)
[![windows ci](https://ci.appveyor.com/api/projects/status/wcbi1e0yx47prhl6?svg=true)](https://ci.appveyor.com/project/olvidalo/gulp-exist)


> A gulp plugin to deploy to and query an eXist-db using eXist's XML-RPC API.

## Prerequisites

In order to make use of `gulp-exist` you will need to have 
[gulp](https://gulpjs.com/docs/en/getting-started/quick-start) installed (in version 5 or later) and Node.js in version 22.19 or later.

And a running [existdb](https://exist-db.org) instance, of course (version 4.11.1 or higher recommended).

## Installation

In your project folder run

```sh
npm install --save-dev gulp @existdb/gulp-exist
```

## Usage

Then create a file with the name `gulpfile.js` in the root of your project with the following contents

```js
const { src } = require('gulp'),
    { createClient } = require('@existdb/gulp-exist')

// authenticate against local eXist instance for development 
const connectionOptions = {
    basic_auth: {
        user: "admin",
        pass: ""
    }
}

const exClient = createClient(connectionOptions)

// deploy all
function deploy () {
    return src('**/*', { cwd: 'build', encoding: false })
        .pipe(exClient.dest({ target: '/db/apps/myapp/' }))
}

exports.default = deploy
```

Now, `gulp deploy` will store all files in the `build` directory to
**/db/apps/myapp** collection in eXist.

Also note, that non-existing collections and sub-folders will be created
automatically for you.

Have a look at the [example gulpfile](https://github.com/eXist-db/gulp-exist/tree/master/spec/examples/gulpfile.js)
for a more complete gulpfile offering more advanced tasks.

## API

### exist.createExistClient([envFile])

Returns a database client, a set of functions to interact with an eXist-db instance.
It is the same database client that [createClient](#existcreateclientoptions) returns,
with the connection read from the environment.
This is the recommended way to connect, as it keeps server
addresses and credentials out of your gulpfile.

The variables below are read.

| variable name | default | description
|----|----|----
| `EXISTDB_USER` | _none_ | the user used to connect to the database and to execute queries with
| `EXISTDB_PASS` | _none_ | the password to authenticate the user against the database
| `EXISTDB_SERVER` | `https://localhost:8443` | the URL of the database instance to connect to (only http and https protocol allowed)
| `EXISTDB_TIMEOUT` | _none_ (waits indefinitely) | milliseconds before a request times out, `0` waits indefinitely
| `EXISTDB_CONNECTIONS` | `16` | how many requests run at the same time at most

**NOTE:** In order to connect to an instance as a user other than `guest`
_both_ `EXISTDB_USER` _and_ `EXISTDB_PASS` have to be set!

Before the environment is read, variables are loaded from the file `envFile`,
if it exists. Variables that are already set in the environment are not
overridden by the file.

##### envFile

Path to the file to load variables from, relative to the current working
directory.

Only this one file is read, parent directories are not searched. This keeps
you safe from surprises: a project that has no file of its own will never
deploy to a database that happens to be configured elsewhere on your machine.
Gulp runs in the folder of your gulpfile, so the default is the `.env` next to
it. To share a file between projects pass its path,
`createExistClient('../.env')` for example.

Type: `string`
Default: `'.env'`

#### Example

```js
import { src } from 'gulp'
import { createExistClient } from '@existdb/gulp-exist'
const exClient = createExistClient()

// deploy all
export function deploy () {
    return src('**/*', { cwd: 'build', encoding: false })
        .pipe(exClient.dest({ target: '/db/apps/myapp/' }))
}
```

Create a `.env` in your project root

```sh
EXISTDB_SERVER=http://localhost:8080
EXISTDB_USER=admin
EXISTDB_PASS=
```

and run

```sh
gulp deploy
```

Or set the variables in the environment, they win over the ones in the file.

```sh
EXISTDB_SERVER=https://my-server.tld \
EXISTDB_USER=app \
EXISTDB_PASS='1 handmade eclectic eclaire' \
gulp deploy
```

### exist.createClient(options)

Returns a database client, a set of functions to interact with an eXist-db instance.
What you can do is dependent on the permissions of the user specified
in the connection options.

The connection options are handed to
[node-exist](https://github.com/eXist-db/node-exist), the library gulp-exist
uses to talk to the database. Only the options listed below are read, any
other option is ignored. Requests are authenticated with HTTP basic
authentication.

#### Options

##### host

Type: `string`
Default: `'localhost'`

##### port

Type: `number`
Default: `8443`

##### path

Path to eXist's XML-RPC endpoint

Type: `string`
Default: `'/exist/xmlrpc'`

##### basic_auth

The credentials used to authenticate requests.
What you can and cannot do depends on the permissions
this user has.

Type: `Object`
Default: 
```js
{ user: 'guest', pass: 'guest' }
```

##### secure

Use HTTPS (or HTTP) to connect to the database instance.
Instead of `secure` you can set `protocol` to `'https:'` or `'http:'`.
If both are set `secure` is used.

**NOTE:** You need a valid certificate installed in the keystore of
exist for connections to remote servers.

Type: `Boolean`
Default: `true`

##### rejectUnauthorized

Only connect over HTTPS, if the certificate of the server is valid.

For `localhost` and loopback addresses like `127.0.0.1` this is off by
default, because it is impossible to have a trusted certificate for them. If you switch it off for a remote server a warning
is logged.

Type: `Boolean`
Default: `true` for remote servers, `false` for local ones

##### timeout

Milliseconds to wait for the response headers and between two chunks of the
response body. `0` waits indefinitely, so long running queries and uploads are
not cut off by the client.

**NOTE:** Before version 7 of gulp-exist requests timed out after 300 seconds.

`existClient.query()` accepts a `timeout` in its
[queryParams](#queryparams) that overrides it for a single query.
`existClient.install()` never times out.

Type: `number`
Default: `0`

##### connections

A database client runs at most this many requests at the same time and opens as many
connections as needed for that. More requests wait in the client until one
finishes. `connections: 1` runs one request at a time.

Whatever the client allows, the server caps how many requests run at the same
time: each one needs a broker from eXist-db's broker pool
(`db-connection/pool/@max` in `conf.xml`, 20 by default). The brokers are
shared with every other user of the instance, the default of 16 leaves a few
of them for others.

Type: `number`
Default: `16`

#### Example

Connecting to a remote server using a secure connection.

```js
const { createClient } = require('@existdb/gulp-exist')
const exClient = createClient({
    host: "my-server.tld",
    protocol: "https:",
    port: 443,
    basic_auth: {
        user: "app",
        pass: "1 handmade eclectic eclaire"
    }
})
```

Connecting to localhost server using a insecure connection.

```js
const { createClient } = require('@existdb/gulp-exist')
const exClient = createClient({
    host: "localhost",
    protocol: "http:",
    port: 8080
})
```

### exist.readOptionsFromEnv()

This is a legacy helper function used to connect with
the settings read from the environment.
[createExistClient](#existcreateexistclientenvfile) calls it for you. If your
gulpfile has

```js
const exClient = createClient(readOptionsFromEnv())
```

you can replace that with

```js
const exClient = createExistClient()
```

The connection is the same, and a `.env` file is loaded in addition, if there
is one.

`readOptionsFromEnv` returns the connection options that are set in the
environment, see [createExistClient](#existcreateexistclientenvfile) for the
variables. Options without a variable set are not part of the result. It does
not load a file.

Call it yourself only if you want to change or add options before you create
the database client.

#### Example

Connect as admin, if no user is set in the environment.

```js
import { createClient, readOptionsFromEnv } from '@existdb/gulp-exist'

const connectionOptions = readOptionsFromEnv()
if (!connectionOptions.basic_auth) {
    connectionOptions.basic_auth = { user: 'admin', pass: '' }
}
const exClient = createClient(connectionOptions)
```

### existClient.dest(options)

Uploads input files to a target collection in eXist.

#### Options

##### target

Remote deployment target collection. Non-existent collections will be created.

Type: `string`
Default `'/db'`

##### html5AsBinary

When set to true, any HTML file that cannot be
parsed as valid XML, will be uploaded as a binary file instead.
HTML5 documents tend to be non well-formed XML.

Formerly `binary_fallback`.
NOTE: Binary documents can not be indexed and therefore are also not
searchable by the eXist-db. This option is only useful for template files.

Type: `boolean`
Default: `false`

##### permissions

Specify remote permissions for files as path-permission pairs.

Type: `Object{path: permissions}`
Default: `{}`

```js
{
    '.secrets/key':   'rwx------',
    'controller.xql': 'rwxr-xr-x'
}
```

#### Example

```js
const { src } = require('gulp')
const { createClient } = require('@existdb/gulp-exist')

// override defaults
const exist = createClient({
    basic_auth: {
        user: 'admin',
        pass: ''
    }
})

function deployWithPermissions () {
    return src('**/*', { cwd: '.', encoding: false })
        .pipe(exist.dest({
            target: '/db/apps/myapp/',
            permissions: { 'controller.xql': 'rwxr-xr-x' }
        }))
}

exports.default = deployWithPermissions
```
### existClient.install(options)

#### Options

##### packageUri (deprecated)

The unique package descriptor of the application to be installed.

**NOTE:** For versions after v4.0.2 this option is ignored and will be read 
from the XAR itself.

##### customPackageRepoUrl

The application repository that will be used to resolve dependencies.
Only needs to be set if the default repository cannot be used.

#### Example

```js
const { src } = require('gulp')
const { createClient } = require('@existdb/gulp-exist')

// override defaults
const exist = createClient({
    basic_auth: {
        user: 'admin',
        pass: ''
    }
})

function install () {
    return src('spec/files/test-app.xar', { encoding: false })
        .pipe(exist.install())
}
```

### existClient.newer(options)

Filters the input stream for files that are newer than their remote counterpart.

#### Options

##### target

Which collection to compare the local files to.

#### Example

Only upload modified files.

```js
const { src } = require('gulp')
const { createClient } = require('@existdb/gulp-exist')

// override some default connection options
const exist = createClient({
    basic_auth: {
        user: 'admin',
        pass: ''
    }
})

const target = '/db/apps/myapp/'  // the collection to write to
const html5AsBinary = true        // upload HTML5 templates as binary


function deployNewer () {
	return src('**/*', { cwd: '.', encoding: false })
		.pipe(exist.newer({ target }))
		.pipe(exist.dest({ target, html5AsBinary }));
}

exports.default = deployNewer
```

### existClient.query(options)

Execute input files as XQuery on the server.

The input files will not be stored in eXist but read locally and executed 
directly. The query results will be logged in the console (can be disabled by
setting `printXqlResults` to `false`). For each input file, the result
of the query will also be emitted as an output file that can optionally be
copied into a local directory for logging. Timestamps will be appended to the
filename. The filename extension of the output files can be controlled with
`xqlOutputExt` (default is `xml`).

#### Query options

##### printXqlResults

Whether to print the results of executed XQuerys to console.

Type: `boolean`
Default: `true`

##### xqlOutputExt

The filename extension that will be used for XQuery result files emitted by
`exist.query()`. Possible values are 'xml' or 'json'.

Type: `string`
Default: `'xml'`

##### queryParams

Query params passed to the eXist-db XMLRPC API
(https://exist-db.org/exist/apps/doc/devguide_xmlrpc). Can be used to pass
query variables (see Example 2).

`timeout` is not passed to eXist-db. It sets the milliseconds after which
this query times out (`0` waits indefinitely) and overrides the
[timeout](#timeout) of the connection.

Type: `Object`
Default: `{}`

#### Example 1

Upload a collection index configuration file and re-index the collection

*scripts/reindex.xq*

```xquery
xquery version "3.1";
declare option exist:serialize "method=json media-type=text/javascript";

map { "success": xmldb:reindex('/db/apps/myapp/data') }
```

*gulpfile.js*

```js
const { src, dest } = require('gulp')
const { createClient } = require('@existdb/gulp-exist')

// override some default connection options
const exist = createClient({
    basic_auth: {
        user: "admin",
        pass: ""
    }
})

const queryConfig = {
	target: '/db/apps/myapp',
	xqlOutputExt: 'json'
}

function deployCollectionXConf () {
	return src('collection.xconf', { cwd: '.' })
		.pipe(exist.dest({
            target: `/db/system/config${queryConfig.target}`
        }))
}

function reindex () {
	return src('scripts/reindex.xq', { cwd: '.' })
		.pipe(exist.query(queryConfig))
        .pipe(dest('logs'))
}

exports.default = series(deployCollectionXConf, reindex)
```

#### Example 2

Pass a variable to the XQuery script.

*scripts/var.xq*

```xquery
(: optionally declare the variable as external :)
declare variable $someVariable external;

<result>{ $someVariable }</result>
```

*gulpfile.js*

```js
const { src, dest } = require('gulp')
const { createClient } = require('@existdb/gulp-exist')

// override some default connection options
const exist = createClient({
    basic_auth: {
        user: "admin",
        pass: ""
    }
})

// set `variables` query parameter
const queryConfig = {
	queryParams: {
	    variables: {
	        someVariable: "some value"
	    }
	}
}

function runQueryWithVariable () {
	return src('scripts/var.xq', { cwd: '.' })
		.pipe(exist.query(queryConfig))
        .pipe(dest('logs'))
}

exports.default = runQueryWithVarible
```

## Define Custom Mime Types

Override the mime type used to store files in exist based on their extension.
`defineMimeTypes` just exposes `mime.define()`.
*NOTE:* attempt to redefine a registered **extension** will throw an error.

Extended by default:
```js
{
    'application/xquery': ['xq', 'xquery', 'xqs', 'xql', 'xqm'],
    'application/xml': ['xconf', 'odd']
}
```

Type: `Object {mimetype: [extensions]}`

##### Example

```js
exist.defineMimeTypes({ 'text/foo': ['bar'] })
```

## More examples

Have a look at the [example gulpfile](https://github.com/eXist-db/gulp-exist/tree/master/spec/examples/gulpfile.js).

### Watch File Changes

`watch` will report when a file has changed. `deployBuild` will run
each time that happens uploading all files that have changed since its
last execution.

```js
const { watch, src, dest, lastRun } = require('gulp')
const { createClient } = require('@existdb/gulp-exist')

// override defaults
const connectionOptions = {
    basic_auth: {
        user: "admin",
        pass: ""
    }
}

const exist = createClient(connectionOptions)

function deployBuild () {
    return src('build/**/*', {
            base: 'build',
            since: lastRun(deployBuild),
            encoding: false
        })
        .pipe(exist.dest({target}))
}

exports.deploy = deployBuild

function watchBuild () {
    watch('build/**/*', series(deployBuild));
}
exports.watch = watchBuild

exports.default = series(deployBuild, watchDeploy)
```

### Create and Install XAR Archive

```js
const { src, dest } = require('gulp'),
    zip = require('gulp-zip'),
    pkg = require('./package.json'),
    { createClient } = require('@existdb/gulp-exist')

// override some default connection options
const exist = createClient({
    basic_auth: {
        user: "admin",
        pass: ""
    }
})

function build {
    // compile everything into the 'build' directory
}

function xar () {
    return src('build/**/*', { base: 'build', encoding: false })
            .pipe(zip(`${pkg.abbrev}-${pkg.version}.xar`))
            .pipe(dest("."));
}

function install () {
    return src(`${pkg.abbrev}-${pkg.version}.xar`, { encoding: false })
      .pipe(exist.install({ packageUri: "http://myapp" }))
}

exports.default = series(build, xar, install)
```

## Test

### Prerequisites

A running instance of eXist-db v2.2+ at localhost port 8443 with an
admin user that has a blank password.

You can override the above settings with environment variables (see [dbconnection.js](https://github.com/eXist-db/gulp-exist/tree/master/spec/dbconnection.js) for details).

### Run the Tests

```sh
npm test
```

[dotenv-cli](https://www.npmjs.com/package/dotenv-cli) can be used here, too:

```sh
dotenv npm test
```
