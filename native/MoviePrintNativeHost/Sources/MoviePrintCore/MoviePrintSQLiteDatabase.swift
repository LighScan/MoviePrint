import Foundation
import CSQLite

public struct MoviePrintReduxStateRow: Equatable {
    public let stateId: String
    public let timeStamp: String
    public let state: String
}

public struct MoviePrintFrameScanRecord: Codable, Equatable {
    public let frameNumber: Int
    public let differenceValue: Double?
    public let meanColor: String?

    public init(frameNumber: Int, differenceValue: Double?, meanColor: String?) {
        self.frameNumber = frameNumber
        self.differenceValue = differenceValue
        self.meanColor = meanColor
    }
}

public struct MoviePrintMovieRecord: Equatable {
    public let id: String
    public let lastModified: Int64?
    public let name: String
    public let path: String
    public let size: Int64?
    public let type: String?
    public let posterFrameId: String?

    public init(
        id: String,
        lastModified: Int64?,
        name: String,
        path: String,
        size: Int64?,
        type: String?,
        posterFrameId: String?
    ) {
        self.id = id
        self.lastModified = lastModified
        self.name = name
        self.path = path
        self.size = size
        self.type = type
        self.posterFrameId = posterFrameId
    }
}

public enum MoviePrintSQLiteError: Error, Equatable {
    case openFailed(String)
    case statementFailed(String)
    case unsupportedSchemaVersion(Int32)
    case invalidFileIdentifier
    case invalidFrameNumber
    case invalidReduxState
    case invalidFaceScanRecord
}

/// Native access to the existing MoviePrint SQLite file.
///
/// The schema and table names intentionally match the Electron application's
/// better-sqlite3 database. This class never deletes or recreates the user's
/// database file. The two historic schema migrations are applied transactionally.
public final class MoviePrintSQLiteDatabase {
    public static let currentSchemaVersion: Int32 = 2
    public static let reduxStateID = "1"

    private var connection: OpaquePointer?

    public init(path: String) throws {
        if path != ":memory:" {
            let folder = URL(fileURLWithPath: path).deletingLastPathComponent()
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        }

        var database: OpaquePointer?
        let openResult = sqlite3_open_v2(
            path,
            &database,
            SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX,
            nil
        )
        guard openResult == SQLITE_OK, let database else {
            let message = database.map { String(cString: sqlite3_errmsg($0)) } ?? "SQLite did not return a database handle."
            if let database { sqlite3_close(database) }
            throw MoviePrintSQLiteError.openFailed(message)
        }

        connection = database
        sqlite3_busy_timeout(database, 5000)

        do {
            try execute("PRAGMA journal_mode = WAL")
            try migrateIfNeeded()
            try createReduxStateTable()
        } catch {
            sqlite3_close(database)
            connection = nil
            throw error
        }
    }

    deinit {
        if let connection {
            sqlite3_close(connection)
        }
    }

    public var schemaVersion: Int32 {
        (try? readUserVersion()) ?? -1
    }

    // MARK: - Redux state

    public func createReduxStateTable() throws {
        try execute("""
        CREATE TABLE IF NOT EXISTS reduxstate(
            stateId TEXT PRIMARY KEY,
            timeStamp TEXT,
            state TEXT
        )
        """)
    }

    public func deleteReduxStateTable() throws {
        try execute("DROP TABLE IF EXISTS reduxstate")
    }

    public func loadReduxState(id: String = MoviePrintSQLiteDatabase.reduxStateID) throws -> MoviePrintReduxStateRow? {
        try createReduxStateTable()
        let statement = try prepare(
            "SELECT stateId, timeStamp, state FROM reduxstate WHERE stateId = ?"
        )
        defer { sqlite3_finalize(statement) }
        try bind(id, to: 1, in: statement)

        let result = sqlite3_step(statement)
        if result == SQLITE_DONE { return nil }
        guard result == SQLITE_ROW else { throw currentStatementError() }

        return MoviePrintReduxStateRow(
            stateId: columnText(statement, 0) ?? id,
            timeStamp: columnText(statement, 1) ?? "",
            state: columnText(statement, 2) ?? ""
        )
    }

    public func saveReduxState(
        id: String = MoviePrintSQLiteDatabase.reduxStateID,
        timeStamp: String,
        state: String
    ) throws {
        guard !id.isEmpty, !state.isEmpty else {
            throw MoviePrintSQLiteError.invalidReduxState
        }
        try createReduxStateTable()
        let statement = try prepare("""
        INSERT OR REPLACE INTO reduxstate(stateId, timeStamp, state)
        VALUES(?, ?, ?)
        """)
        defer { sqlite3_finalize(statement) }
        try bind(id, to: 1, in: statement)
        try bind(timeStamp, to: 2, in: statement)
        try bind(state, to: 3, in: statement)
        try stepDone(statement)
    }

    // MARK: - Movie list

    public func createMovieListTable() throws {
        try execute("""
        CREATE TABLE IF NOT EXISTS movielist(
            id TEXT,
            lastModified INTEGER,
            name TEXT,
            path TEXT,
            size INTEGER,
            type TEXT,
            posterFrameId TEXT
        )
        """)
    }

    public func deleteMovieListTable() throws {
        try execute("DROP TABLE IF EXISTS movielist")
    }

    public func insertMovie(_ movie: MoviePrintMovieRecord) throws {
        try createMovieListTable()
        let statement = try prepare("""
        INSERT INTO movielist(id, lastModified, name, path, size, type, posterFrameId)
        VALUES(?, ?, ?, ?, ?, ?, ?)
        """)
        defer { sqlite3_finalize(statement) }
        try bind(movie.id, to: 1, in: statement)
        try bind(movie.lastModified, to: 2, in: statement)
        try bind(movie.name, to: 3, in: statement)
        try bind(movie.path, to: 4, in: statement)
        try bind(movie.size, to: 5, in: statement)
        try bind(movie.type, to: 6, in: statement)
        try bind(movie.posterFrameId, to: 7, in: statement)
        try stepDone(statement)
    }

    // MARK: - Frame and face scan tables

    public func createFrameScanTable(fileId: String) throws {
        let table = try frameScanTableName(fileId)
        try execute("""
        CREATE TABLE IF NOT EXISTS "\(table)"(
            frameNumber INTEGER PRIMARY KEY,
            differenceValue REAL,
            meanColor TEXT,
            faceObject TEXT
        )
        """)
    }

    public func deleteFrameScanTables(fileId: String? = nil) throws {
        if let fileId {
            let table = try frameScanTableName(fileId)
            try execute("DROP TABLE IF EXISTS \"\(table)\"")
            return
        }

        for table in try tableNames(withPrefix: "frameScan_") {
            try execute("DROP TABLE IF EXISTS \"\(table)\"")
        }
    }

    public func insertFrameScanArray(_ records: [MoviePrintFrameScanRecord], fileId: String) throws {
        guard records.allSatisfy({ $0.frameNumber >= 0 }) else {
            throw MoviePrintSQLiteError.invalidFrameNumber
        }
        let table = try frameScanTableName(fileId)
        try createFrameScanTable(fileId: fileId)
        try inTransaction {
            let statement = try prepare("""
            INSERT INTO "\(table)"(frameNumber, differenceValue, meanColor)
            VALUES(?, ?, ?)
            ON CONFLICT(frameNumber) DO UPDATE SET
                differenceValue = excluded.differenceValue,
                meanColor = excluded.meanColor
            """)
            defer { sqlite3_finalize(statement) }

            for record in records {
                sqlite3_reset(statement)
                sqlite3_clear_bindings(statement)
                try bind(Int64(record.frameNumber), to: 1, in: statement)
                try bind(record.differenceValue, to: 2, in: statement)
                try bind(record.meanColor, to: 3, in: statement)
                try stepDone(statement)
            }
        }
    }

    public func insertFaceScanArray(_ records: [[String: Any]], fileId: String) throws {
        let table = try frameScanTableName(fileId)
        try createFrameScanTable(fileId: fileId)
        try inTransaction {
            let statement = try prepare("""
            INSERT INTO "\(table)"(frameNumber, faceObject)
            VALUES(?, ?)
            ON CONFLICT(frameNumber) DO UPDATE SET faceObject = excluded.faceObject
            """)
            defer { sqlite3_finalize(statement) }

            for record in records {
                guard let frameNumber = record["frameNumber"] as? Int, frameNumber >= 0 else {
                    throw MoviePrintSQLiteError.invalidFaceScanRecord
                }
                let data = try JSONSerialization.data(withJSONObject: record, options: [.fragmentsAllowed, .sortedKeys])
                guard let json = String(data: data, encoding: .utf8) else {
                    throw MoviePrintSQLiteError.invalidFaceScanRecord
                }

                sqlite3_reset(statement)
                sqlite3_clear_bindings(statement)
                try bind(Int64(frameNumber), to: 1, in: statement)
                try bind(json, to: 2, in: statement)
                try stepDone(statement)
            }
        }
    }

    public func getFrameScanByFileId(_ fileId: String) throws -> [MoviePrintFrameScanRecord] {
        let table = try frameScanTableName(fileId)
        guard try tableExists(table) else { return [] }
        let statement = try prepare("""
        SELECT frameNumber, differenceValue, meanColor
        FROM "\(table)"
        WHERE differenceValue IS NOT NULL
        ORDER BY frameNumber ASC
        """)
        defer { sqlite3_finalize(statement) }

        var records: [MoviePrintFrameScanRecord] = []
        while true {
            let result = sqlite3_step(statement)
            if result == SQLITE_DONE { break }
            guard result == SQLITE_ROW else { throw currentStatementError() }
            records.append(MoviePrintFrameScanRecord(
                frameNumber: Int(sqlite3_column_int64(statement, 0)),
                differenceValue: sqlite3_column_type(statement, 1) == SQLITE_NULL
                    ? nil : sqlite3_column_double(statement, 1),
                meanColor: columnText(statement, 2)
            ))
        }
        return records
    }

    public func getFaceScanByFileId(
        _ fileId: String,
        frameNumbers: [Int]? = nil
    ) throws -> [[String: Any]] {
        let table = try frameScanTableName(fileId)
        guard try tableExists(table) else { return [] }

        let statement: OpaquePointer
        if let frameNumbers {
            if frameNumbers.isEmpty { return [] }
            let placeholders = Array(repeating: "?", count: frameNumbers.count).joined(separator: ",")
            statement = try prepare("""
            SELECT faceObject FROM "\(table)"
            WHERE frameNumber IN (\(placeholders)) AND faceObject IS NOT NULL
            ORDER BY frameNumber ASC
            """)
            for (index, frameNumber) in frameNumbers.enumerated() {
                try bind(Int64(frameNumber), to: Int32(index + 1), in: statement)
            }
        } else {
            statement = try prepare("""
            SELECT faceObject FROM "\(table)"
            WHERE faceObject IS NOT NULL
            ORDER BY frameNumber ASC
            """)
        }
        defer { sqlite3_finalize(statement) }

        var records: [[String: Any]] = []
        while true {
            let result = sqlite3_step(statement)
            if result == SQLITE_DONE { break }
            guard result == SQLITE_ROW else { throw currentStatementError() }
            guard let json = columnText(statement, 0),
                  let data = json.data(using: .utf8),
                  let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                continue
            }
            records.append(object)
        }
        return records
    }

    public func getFrameScanCount(_ fileId: String) throws -> Int? {
        let table = try frameScanTableName(fileId)
        guard try tableExists(table) else { return nil }
        let statement = try prepare("""
        SELECT COUNT(frameNumber) FROM "\(table)"
        WHERE differenceValue IS NOT NULL
        """)
        defer { sqlite3_finalize(statement) }
        guard sqlite3_step(statement) == SQLITE_ROW else { throw currentStatementError() }
        return Int(sqlite3_column_int64(statement, 0))
    }

    public func containsTable(named name: String) throws -> Bool {
        guard Self.isSafeIdentifier(name) else {
            throw MoviePrintSQLiteError.invalidFileIdentifier
        }
        return try tableExists(name)
    }

    // MARK: - Schema migrations

    private func migrateIfNeeded() throws {
        let version = try readUserVersion()
        guard version <= Self.currentSchemaVersion else {
            throw MoviePrintSQLiteError.unsupportedSchemaVersion(version)
        }

        if version == 0 {
            try inTransaction {
                if try tableExists("frameScanList") {
                    let columns = try tableColumns("frameScanList")
                    if columns.contains("meanValue") && !columns.contains("differenceValue") {
                        try execute("""
                        ALTER TABLE "frameScanList"
                        RENAME COLUMN "meanValue" TO "differenceValue"
                        """)
                    }
                }
                try execute("PRAGMA user_version = 1")
            }
        }

        if try readUserVersion() < 2 {
            try inTransaction {
                if try tableExists("frameScanList") {
                    let columns = try tableColumns("frameScanList")
                    guard columns.contains("fileId"), columns.contains("frameNumber") else {
                        throw MoviePrintSQLiteError.statementFailed(
                            "Legacy frameScanList is missing fileId or frameNumber."
                        )
                    }

                    let idsStatement = try prepare(
                        "SELECT DISTINCT fileId FROM frameScanList WHERE fileId IS NOT NULL"
                    )
                    var fileIds: [String] = []
                    while true {
                        let result = sqlite3_step(idsStatement)
                        if result == SQLITE_DONE { break }
                        guard result == SQLITE_ROW else {
                            sqlite3_finalize(idsStatement)
                            throw currentStatementError()
                        }
                        if let fileId = columnText(idsStatement, 0) {
                            fileIds.append(fileId)
                        }
                    }
                    sqlite3_finalize(idsStatement)

                    let fields = ["frameNumber", "differenceValue", "meanColor", "faceObject"]
                        .filter { columns.contains($0) }
                    let fieldList = fields.joined(separator: ", ")
                    for fileId in fileIds {
                        let target = try frameScanTableName(fileId)
                        try createFrameScanTable(fileId: fileId)
                        let copy = try prepare("""
                        INSERT OR REPLACE INTO "\(target)"(\(fieldList))
                        SELECT \(fieldList) FROM "frameScanList" WHERE fileId = ?
                        """)
                        defer { sqlite3_finalize(copy) }
                        try bind(fileId, to: 1, in: copy)
                        try stepDone(copy)
                    }
                    try execute("DROP TABLE IF EXISTS frameScanList")
                }
                try execute("PRAGMA user_version = 2")
            }
        }
    }

    // MARK: - SQLite helpers

    private func inTransaction<T>(_ operation: () throws -> T) throws -> T {
        try execute("BEGIN IMMEDIATE")
        do {
            let result = try operation()
            try execute("COMMIT")
            return result
        } catch {
            try? execute("ROLLBACK")
            throw error
        }
    }

    private func execute(_ sql: String) throws {
        guard let connection else {
            throw MoviePrintSQLiteError.statementFailed("The SQLite connection is closed.")
        }
        var errorMessage: UnsafeMutablePointer<CChar>?
        let result = sqlite3_exec(connection, sql, nil, nil, &errorMessage)
        guard result == SQLITE_OK else {
            let message = errorMessage.map { String(cString: $0) } ?? String(cString: sqlite3_errmsg(connection))
            if let errorMessage { sqlite3_free(errorMessage) }
            throw MoviePrintSQLiteError.statementFailed(message)
        }
    }

    private func prepare(_ sql: String) throws -> OpaquePointer {
        guard let connection else {
            throw MoviePrintSQLiteError.statementFailed("The SQLite connection is closed.")
        }
        var statement: OpaquePointer?
        let result = sqlite3_prepare_v2(connection, sql, -1, &statement, nil)
        guard result == SQLITE_OK, let statement else {
            throw MoviePrintSQLiteError.statementFailed(String(cString: sqlite3_errmsg(connection)))
        }
        return statement
    }

    private func stepDone(_ statement: OpaquePointer) throws {
        let result = sqlite3_step(statement)
        guard result == SQLITE_DONE else { throw currentStatementError() }
    }

    private func currentStatementError() -> MoviePrintSQLiteError {
        guard let connection else {
            return .statementFailed("The SQLite connection is closed.")
        }
        return .statementFailed(String(cString: sqlite3_errmsg(connection)))
    }

    private func bind(_ value: String, to index: Int32, in statement: OpaquePointer) throws {
        let result = value.withCString {
            sqlite3_bind_text(statement, index, $0, -1, Self.transient)
        }
        guard result == SQLITE_OK else { throw currentStatementError() }
    }

    private func bind(_ value: String?, to index: Int32, in statement: OpaquePointer) throws {
        guard let value else {
            let result = sqlite3_bind_null(statement, index)
            guard result == SQLITE_OK else { throw currentStatementError() }
            return
        }
        try bind(value, to: index, in: statement)
    }

    private func bind(_ value: Int64?, to index: Int32, in statement: OpaquePointer) throws {
        guard let value else {
            let result = sqlite3_bind_null(statement, index)
            guard result == SQLITE_OK else { throw currentStatementError() }
            return
        }
        let result = sqlite3_bind_int64(statement, index, value)
        guard result == SQLITE_OK else { throw currentStatementError() }
    }

    private func bind(_ value: Double?, to index: Int32, in statement: OpaquePointer) throws {
        guard let value else {
            let result = sqlite3_bind_null(statement, index)
            guard result == SQLITE_OK else { throw currentStatementError() }
            return
        }
        let result = sqlite3_bind_double(statement, index, value)
        guard result == SQLITE_OK else { throw currentStatementError() }
    }

    private func columnText(_ statement: OpaquePointer, _ index: Int32) -> String? {
        guard let pointer = sqlite3_column_text(statement, index) else { return nil }
        return String(cString: UnsafeRawPointer(pointer).assumingMemoryBound(to: CChar.self))
    }

    private func readUserVersion() throws -> Int32 {
        let statement = try prepare("PRAGMA user_version")
        defer { sqlite3_finalize(statement) }
        guard sqlite3_step(statement) == SQLITE_ROW else { throw currentStatementError() }
        return sqlite3_column_int(statement, 0)
    }

    private func tableExists(_ tableName: String) throws -> Bool {
        let statement = try prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
        defer { sqlite3_finalize(statement) }
        try bind(tableName, to: 1, in: statement)
        let result = sqlite3_step(statement)
        if result == SQLITE_ROW { return true }
        if result == SQLITE_DONE { return false }
        throw currentStatementError()
    }

    private func tableColumns(_ tableName: String) throws -> Set<String> {
        guard Self.isSafeIdentifier(tableName) else {
            throw MoviePrintSQLiteError.invalidFileIdentifier
        }
        let statement = try prepare("PRAGMA table_info(\"\(tableName)\")")
        defer { sqlite3_finalize(statement) }
        var columns: Set<String> = []
        while true {
            let result = sqlite3_step(statement)
            if result == SQLITE_DONE { break }
            guard result == SQLITE_ROW else { throw currentStatementError() }
            if let name = columnText(statement, 1) {
                columns.insert(name)
            }
        }
        return columns
    }

    private func tableNames(withPrefix prefix: String) throws -> [String] {
        let statement = try prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE ? ORDER BY name"
        )
        defer { sqlite3_finalize(statement) }
        try bind(prefix + "%", to: 1, in: statement)
        var names: [String] = []
        while true {
            let result = sqlite3_step(statement)
            if result == SQLITE_DONE { break }
            guard result == SQLITE_ROW else { throw currentStatementError() }
            if let name = columnText(statement, 0), Self.isSafeIdentifier(name) {
                names.append(name)
            }
        }
        return names
    }

    private func frameScanTableName(_ fileId: String) throws -> String {
        guard !fileId.isEmpty else { throw MoviePrintSQLiteError.invalidFileIdentifier }
        let name = "frameScan_" + fileId.replacingOccurrences(of: "-", with: "_")
        guard Self.isSafeIdentifier(name) else { throw MoviePrintSQLiteError.invalidFileIdentifier }
        return name
    }

    private static func isSafeIdentifier(_ value: String) -> Bool {
        !value.isEmpty && value.unicodeScalars.allSatisfy {
            CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_").contains($0)
        }
    }

    private static let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
}
