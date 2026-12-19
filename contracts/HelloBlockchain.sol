// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title Contrat minimal de vérification du pipeline de compilation et de déploiement
contract HelloBlockchain {
    string public message;

    constructor() {
        message = "OliveChain";
    }

    function updateMessage(string memory newMessage) public {
        message = newMessage;
    }
}
