-- AlterTable
ALTER TABLE `Category` ADD COLUMN `essential` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `Anomaly` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `severity` VARCHAR(191) NOT NULL DEFAULT 'warn',
    `title` VARCHAR(191) NOT NULL,
    `detail` TEXT NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `transactionId` INTEGER NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'new',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reviewedAt` DATETIME(3) NULL,

    PRIMARY KEY (`id`),
    UNIQUE INDEX `Anomaly_userId_key_key`(`userId`, `key`),
    INDEX `Anomaly_userId_status_idx`(`userId`, `status`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Anomaly` ADD CONSTRAINT `Anomaly_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
