// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./ActorManagement.sol";
import "./SupplyChain.sol";

/// @title Certificats qualité des lots d'huile d'olive
/// @notice Un laboratoire enregistre l'analyse d'un lot ; le contrat en déduit la catégorie
///         commerciale selon les critères du Conseil oléicole international (COI).
///         Les limites sont réglables par l'administrateur pour suivre les révisions de la norme.
contract QualityControl {
    enum Grade {
        UNCLASSIFIED,
        EXTRA_VIRGIN, // huile d'olive vierge extra
        VIRGIN, // huile d'olive vierge
        LAMPANTE // hors limites des huiles vierges : impropre à la consommation en l'état
    }

    /// @dev Valeurs en entiers à virgule fixe :
    ///      acidity en centièmes de % (0,80 % -> 80) ; peroxide en dixièmes de meq O2/kg (20,0 -> 200) ;
    ///      k232, k270 et deltaK en millièmes (2,50 -> 2500) ; médianes du panel en dixièmes (3,5 -> 35).
    struct Measures {
        uint32 acidity;
        uint32 peroxide;
        uint32 k232;
        uint32 k270;
        int32 deltaK;
        uint32 medianDefect;
        uint32 medianFruity;
    }

    /// @dev Limites maximales d'une catégorie (mêmes unités que Measures). Le fruité doit toujours être > 0.
    struct Limits {
        uint32 maxAcidity;
        uint32 maxPeroxide;
        uint32 maxK232;
        uint32 maxK270;
        int32 maxDeltaK;
        uint32 maxMedianDefect;
    }

    struct Analysis {
        address laboratory;
        Measures measures;
        Grade grade;
        string reportRef; // référence du rapport d'analyse du laboratoire
        uint256 timestamp;
    }

    ActorManagement public immutable actorManagement;
    SupplyChain public immutable supplyChain;

    mapping(Grade => Limits) private limits;
    mapping(uint256 => Analysis[]) private analyses;

    event QualityAnalyzed(
        uint256 indexed batchId,
        address indexed laboratory,
        Grade grade,
        string reportRef,
        uint256 timestamp
    );
    event LimitsUpdated(Grade grade, uint256 timestamp);

    constructor(address actorManagementAddress, address supplyChainAddress) {
        require(actorManagementAddress != address(0) && supplyChainAddress != address(0), "Invalid address");
        actorManagement = ActorManagement(actorManagementAddress);
        supplyChain = SupplyChain(supplyChainAddress);

        // Huile d'olive vierge extra : acidité <= 0,80 %, peroxydes <= 20,0, K232 <= 2,50,
        // K270 <= 0,22, ΔK <= 0,01, médiane du défaut = 0 (norme COI/T.15/NC n° 3).
        limits[Grade.EXTRA_VIRGIN] = Limits(80, 200, 2500, 220, 10, 0);
        // Huile d'olive vierge : acidité <= 2,0 %, peroxydes <= 20,0, K232 <= 2,60, K270 <= 0,25,
        // ΔK <= 0,01, médiane du défaut <= 3,5. Valeurs à confirmer avec la version en vigueur de la norme.
        limits[Grade.VIRGIN] = Limits(200, 200, 2600, 250, 10, 35);
    }

    /// @notice Enregistre l'analyse d'un lot et renvoie la catégorie calculée.
    function recordAnalysis(
        uint256 batchId,
        Measures calldata measures,
        string calldata reportRef
    ) external returns (Grade grade) {
        require(
            actorManagement.isActiveRole(msg.sender, ActorManagement.Role.LABORATORY),
            "Only an active laboratory"
        );
        require(batchId > 0 && batchId < supplyChain.nextBatchId(), "Batch does not exist");

        grade = classify(measures);
        analyses[batchId].push(Analysis(msg.sender, measures, grade, reportRef, block.timestamp));
        emit QualityAnalyzed(batchId, msg.sender, grade, reportRef, block.timestamp);
    }

    /// @notice Catégorie correspondant à des mesures, selon les limites en vigueur.
    function classify(Measures memory m) public view returns (Grade) {
        if (m.medianFruity == 0) return Grade.LAMPANTE;
        if (_within(m, limits[Grade.EXTRA_VIRGIN])) return Grade.EXTRA_VIRGIN;
        if (_within(m, limits[Grade.VIRGIN])) return Grade.VIRGIN;
        return Grade.LAMPANTE;
    }

    function setLimits(Grade grade, Limits calldata newLimits) external {
        require(
            actorManagement.isActiveRole(msg.sender, ActorManagement.Role.ADMIN),
            "Only an active admin"
        );
        require(grade == Grade.EXTRA_VIRGIN || grade == Grade.VIRGIN, "Only extra virgin or virgin limits");
        limits[grade] = newLimits;
        emit LimitsUpdated(grade, block.timestamp);
    }

    function getLimits(Grade grade) external view returns (Limits memory) {
        return limits[grade];
    }

    function getAnalyses(uint256 batchId) external view returns (Analysis[] memory) {
        return analyses[batchId];
    }

    function _within(Measures memory m, Limits storage l) private view returns (bool) {
        return
            m.acidity <= l.maxAcidity &&
            m.peroxide <= l.maxPeroxide &&
            m.k232 <= l.maxK232 &&
            m.k270 <= l.maxK270 &&
            m.deltaK <= l.maxDeltaK &&
            m.medianDefect <= l.maxMedianDefect;
    }
}
