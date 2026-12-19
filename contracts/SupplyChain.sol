// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./ActorManagement.sol";

/// @title Gestion des lots, des transferts, des incidents et de la traçabilité
/// @notice Les permissions sont vérifiées auprès du contrat ActorManagement.
///         Ordre imposé : PRODUCER -> TRANSPORTER -> DISTRIBUTOR -> RETAILER.
contract SupplyChain {
    enum BatchStatus {
        CREATED,
        IN_TRANSIT,
        RECEIVED,
        AVAILABLE_FOR_SALE
    }

    enum TransferStatus {
        NONE,
        PENDING,
        ACCEPTED,
        REJECTED
    }

    struct Batch {
        uint256 id;
        string productName;
        string batchNumber;
        string origin;
        uint256 quantity;
        uint256 productionDate; // timestamp Unix (secondes)
        address producer;
        address currentHolder;
        BatchStatus status;
    }

    struct Transfer {
        uint256 batchId;
        address sender;
        address receiver;
        TransferStatus status;
        BatchStatus previousStatus; // statut à restaurer en cas de rejet
        uint256 timestamp;
    }

    struct Incident {
        uint256 batchId;
        address reporter;
        string description;
        uint256 timestamp;
    }

    ActorManagement public immutable actorManagement;

    uint256 public nextBatchId = 1;

    mapping(uint256 => Batch) public batches;
    mapping(uint256 => Transfer) public transfers; // dernier transfert de chaque lot
    mapping(uint256 => Incident[]) private incidents;
    mapping(bytes32 => bool) public batchNumberUsed;

    // Lots auxquels une adresse a participé (création ou réception)
    mapping(address => uint256[]) private batchesOf;
    mapping(address => mapping(uint256 => bool)) private involved;

    event BatchCreated(
        uint256 indexed batchId,
        address indexed producer,
        string productName,
        string batchNumber,
        uint256 timestamp
    );
    event BatchTransferred(uint256 indexed batchId, address indexed from, address indexed to, uint256 timestamp);
    event BatchReceived(uint256 indexed batchId, address indexed from, address indexed to, uint256 timestamp);
    event BatchRejected(
        uint256 indexed batchId,
        address indexed from,
        address indexed to,
        string reason,
        uint256 timestamp
    );
    event IncidentReported(uint256 indexed batchId, address indexed reporter, string description, uint256 timestamp);
    event BatchStatusUpdated(uint256 indexed batchId, BatchStatus status, uint256 timestamp);

    modifier batchExists(uint256 batchId) {
        require(batchId > 0 && batchId < nextBatchId, "Batch does not exist");
        _;
    }

    modifier onlyActive() {
        require(actorManagement.isActive(msg.sender), "Caller is not an active actor");
        _;
    }

    constructor(address actorManagementAddress) {
        require(actorManagementAddress != address(0), "Invalid ActorManagement address");
        actorManagement = ActorManagement(actorManagementAddress);
    }

    // ---------------------------------------------------------------------
    // Lots
    // ---------------------------------------------------------------------

    function createBatch(
        string calldata productName,
        string calldata batchNumber,
        string calldata origin,
        uint256 quantity,
        uint256 productionDate
    ) external returns (uint256) {
        require(
            actorManagement.isActiveRole(msg.sender, ActorManagement.Role.PRODUCER),
            "Only an active producer can create batches"
        );
        require(bytes(productName).length > 0, "Product name required");
        require(bytes(batchNumber).length > 0, "Batch number required");
        require(quantity > 0, "Quantity must be positive");

        bytes32 numberKey = keccak256(bytes(batchNumber));
        require(!batchNumberUsed[numberKey], "Batch number already used");
        batchNumberUsed[numberKey] = true;

        uint256 id = nextBatchId++;
        batches[id] = Batch({
            id: id,
            productName: productName,
            batchNumber: batchNumber,
            origin: origin,
            quantity: quantity,
            productionDate: productionDate,
            producer: msg.sender,
            currentHolder: msg.sender,
            status: BatchStatus.CREATED
        });
        _track(msg.sender, id);

        emit BatchCreated(id, msg.sender, productName, batchNumber, block.timestamp);
        emit BatchStatusUpdated(id, BatchStatus.CREATED, block.timestamp);
        return id;
    }

    function markAvailableForSale(uint256 batchId) external batchExists(batchId) {
        Batch storage b = batches[batchId];
        require(
            actorManagement.isActiveRole(msg.sender, ActorManagement.Role.RETAILER),
            "Only an active retailer"
        );
        require(b.currentHolder == msg.sender, "Caller is not the current holder");
        require(b.status == BatchStatus.RECEIVED, "Batch must be received first");

        b.status = BatchStatus.AVAILABLE_FOR_SALE;
        emit BatchStatusUpdated(batchId, BatchStatus.AVAILABLE_FOR_SALE, block.timestamp);
    }

    // ---------------------------------------------------------------------
    // Transferts
    // ---------------------------------------------------------------------

    function initiateTransfer(uint256 batchId, address receiver) external onlyActive batchExists(batchId) {
        Batch storage b = batches[batchId];
        require(b.currentHolder == msg.sender, "Caller is not the current holder");
        require(transfers[batchId].status != TransferStatus.PENDING, "A transfer is already pending");
        require(
            b.status == BatchStatus.CREATED || b.status == BatchStatus.RECEIVED,
            "Batch cannot be transferred in its current status"
        );
        require(receiver != msg.sender, "Cannot transfer to yourself");
        require(actorManagement.isActive(receiver), "Receiver is not an active actor");

        ActorManagement.Role expected = _nextRole(actorManagement.getRole(msg.sender));
        require(expected != ActorManagement.Role.NONE, "Caller role cannot transfer");
        require(actorManagement.getRole(receiver) == expected, "Receiver role not allowed at this step");

        transfers[batchId] = Transfer({
            batchId: batchId,
            sender: msg.sender,
            receiver: receiver,
            status: TransferStatus.PENDING,
            previousStatus: b.status,
            timestamp: block.timestamp
        });
        b.status = BatchStatus.IN_TRANSIT;

        emit BatchTransferred(batchId, msg.sender, receiver, block.timestamp);
        emit BatchStatusUpdated(batchId, BatchStatus.IN_TRANSIT, block.timestamp);
    }

    function acceptTransfer(uint256 batchId) external onlyActive batchExists(batchId) {
        Transfer storage t = transfers[batchId];
        require(t.status == TransferStatus.PENDING, "No pending transfer");
        require(t.receiver == msg.sender, "Caller is not the receiver");

        Batch storage b = batches[batchId];
        t.status = TransferStatus.ACCEPTED;
        t.timestamp = block.timestamp;
        b.currentHolder = msg.sender;
        b.status = BatchStatus.RECEIVED;
        _track(msg.sender, batchId);

        emit BatchReceived(batchId, t.sender, msg.sender, block.timestamp);
        emit BatchStatusUpdated(batchId, BatchStatus.RECEIVED, block.timestamp);
    }

    function rejectTransfer(uint256 batchId, string calldata reason) external onlyActive batchExists(batchId) {
        Transfer storage t = transfers[batchId];
        require(t.status == TransferStatus.PENDING, "No pending transfer");
        require(t.receiver == msg.sender, "Caller is not the receiver");

        Batch storage b = batches[batchId];
        t.status = TransferStatus.REJECTED;
        t.timestamp = block.timestamp;
        b.status = t.previousStatus; // le détenteur ne change pas

        emit BatchRejected(batchId, t.sender, msg.sender, reason, block.timestamp);
        emit BatchStatusUpdated(batchId, b.status, block.timestamp);
    }

    // ---------------------------------------------------------------------
    // Incidents
    // ---------------------------------------------------------------------

    function reportIncident(uint256 batchId, string calldata description) external onlyActive batchExists(batchId) {
        require(bytes(description).length > 0, "Description required");
        Transfer storage t = transfers[batchId];
        bool isHolder = batches[batchId].currentHolder == msg.sender;
        bool isPendingReceiver = t.status == TransferStatus.PENDING && t.receiver == msg.sender;
        require(isHolder || isPendingReceiver, "Only holder or pending receiver");

        incidents[batchId].push(Incident(batchId, msg.sender, description, block.timestamp));
        emit IncidentReported(batchId, msg.sender, description, block.timestamp);
    }

    // ---------------------------------------------------------------------
    // Lecture
    // ---------------------------------------------------------------------

    function getBatch(uint256 batchId) external view batchExists(batchId) returns (Batch memory) {
        return batches[batchId];
    }

    function getTransfer(uint256 batchId) external view batchExists(batchId) returns (Transfer memory) {
        return transfers[batchId];
    }

    function getIncidents(uint256 batchId) external view batchExists(batchId) returns (Incident[] memory) {
        return incidents[batchId];
    }

    function getBatchesOf(address account) external view returns (uint256[] memory) {
        return batchesOf[account];
    }

    /// @notice IDs des lots actuellement détenus par `account`.
    function getBatchesHeldBy(address account) external view returns (uint256[] memory) {
        uint256 count;
        for (uint256 i = 1; i < nextBatchId; i++) {
            if (batches[i].currentHolder == account) count++;
        }
        uint256[] memory ids = new uint256[](count);
        uint256 k;
        for (uint256 i = 1; i < nextBatchId; i++) {
            if (batches[i].currentHolder == account) ids[k++] = i;
        }
        return ids;
    }

    /// @notice IDs des lots dont un transfert vers `account` est en attente.
    function getPendingFor(address account) external view returns (uint256[] memory) {
        uint256 count;
        for (uint256 i = 1; i < nextBatchId; i++) {
            if (transfers[i].status == TransferStatus.PENDING && transfers[i].receiver == account) count++;
        }
        uint256[] memory ids = new uint256[](count);
        uint256 k;
        for (uint256 i = 1; i < nextBatchId; i++) {
            if (transfers[i].status == TransferStatus.PENDING && transfers[i].receiver == account) ids[k++] = i;
        }
        return ids;
    }

    // ---------------------------------------------------------------------

    function _nextRole(ActorManagement.Role role) private pure returns (ActorManagement.Role) {
        if (role == ActorManagement.Role.PRODUCER) return ActorManagement.Role.TRANSPORTER;
        if (role == ActorManagement.Role.TRANSPORTER) return ActorManagement.Role.DISTRIBUTOR;
        if (role == ActorManagement.Role.DISTRIBUTOR) return ActorManagement.Role.RETAILER;
        return ActorManagement.Role.NONE;
    }

    function _track(address account, uint256 batchId) private {
        if (!involved[account][batchId]) {
            involved[account][batchId] = true;
            batchesOf[account].push(batchId);
        }
    }
}
