// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title Gestion des acteurs de la chaîne d'approvisionnement
/// @notice Associe chaque adresse Ethereum à un rôle métier et à un statut actif/inactif.
contract ActorManagement {
    enum Role {
        NONE,
        ADMIN,
        PRODUCER,
        TRANSPORTER,
        DISTRIBUTOR,
        RETAILER,
        LABORATORY // hors chaîne de transfert : certifie la qualité des lots
    }

    struct Actor {
        string name;
        string organization;
        Role role;
        bool active;
    }

    mapping(address => Actor) public actors;
    address[] private actorList;

    event ActorRegistered(address indexed account, string name, string organization, Role role);
    event ActorStatusChanged(address indexed account, bool active);

    modifier onlyAdmin() {
        Actor storage a = actors[msg.sender];
        require(a.role == Role.ADMIN && a.active, "Only admin");
        _;
    }

    modifier exists(address account) {
        require(actors[account].role != Role.NONE, "Actor not registered");
        _;
    }

    constructor() {
        _register(msg.sender, "Administrator", "OliveChain Platform", Role.ADMIN);
    }

    // ---------------------------------------------------------------------
    // Administration
    // ---------------------------------------------------------------------

    function registerActor(
        address account,
        string calldata name,
        string calldata organization,
        Role role
    ) external onlyAdmin {
        require(account != address(0), "Invalid address");
        require(role != Role.NONE, "Invalid role");
        require(actors[account].role == Role.NONE, "Actor already registered");
        require(bytes(name).length > 0, "Name required");
        _register(account, name, organization, role);
    }

    function activateActor(address account) external onlyAdmin exists(account) {
        require(!actors[account].active, "Already active");
        actors[account].active = true;
        emit ActorStatusChanged(account, true);
    }

    function deactivateActor(address account) external onlyAdmin exists(account) {
        require(account != msg.sender, "Admin cannot deactivate itself");
        require(actors[account].active, "Already inactive");
        actors[account].active = false;
        emit ActorStatusChanged(account, false);
    }

    // ---------------------------------------------------------------------
    // Lecture
    // ---------------------------------------------------------------------

    function getActor(address account)
        external
        view
        returns (string memory name, string memory organization, Role role, bool active)
    {
        Actor storage a = actors[account];
        return (a.name, a.organization, a.role, a.active);
    }

    function getRole(address account) external view returns (Role) {
        return actors[account].role;
    }

    /// @notice Vrai si `account` est actif et possède le rôle `role`.
    function isActiveRole(address account, Role role) external view returns (bool) {
        Actor storage a = actors[account];
        return a.active && a.role == role;
    }

    function isActive(address account) external view returns (bool) {
        Actor storage a = actors[account];
        return a.active && a.role != Role.NONE;
    }

    function getActorCount() external view returns (uint256) {
        return actorList.length;
    }

    function getActorAt(uint256 index) external view returns (address) {
        require(index < actorList.length, "Index out of range");
        return actorList[index];
    }

    // ---------------------------------------------------------------------

    function _register(address account, string memory name, string memory organization, Role role) private {
        actors[account] = Actor(name, organization, role, true);
        actorList.push(account);
        emit ActorRegistered(account, name, organization, role);
    }
}
